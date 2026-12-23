#!/usr/bin/env python3
"""Build the offline (paid) copy of Sons of the Nile.

WHAT IT DOES
The served game is a set of ES modules that fetch their assets, and a browser refuses both
of those on a file:// page, so a downloaded copy dies at once. This script reads the repo
and writes a folder that runs from disk with no server:

  index.html    the page, with play.css inlined and the intro gate's own small controller
  bundle.js     every module in the graph flattened into one classic script, stamp baked in
  assets.js     the asset bundles, music, voice files and guardian model as data: URLs
  intro.mp4     copied as-is
  intro-poster.jpg

HOW TO RUN IT
  python3 build_disk.py                  # free/demo copy, built from /workspace/nile-final
  PAID=1 python3 build_disk.py           # paid copy: DEMO false, PAID true (full ladder)
  STRIP=1 PAID=1 python3 build_disk.py   # the shipped paid file: qa hooks neutralised
  SRC=/path/to/repo OUT=/path/to/out python3 build_disk.py

Then zip the output folder and upload it. Expect about 63 MB in the folder and about 39 MB
zipped, in five files, which is inside itch's limits for a downloadable upload.

WHAT IT DOES NOT DO
It never writes to the repo. The repo keeps its module layout so the served build keeps
working; the flattening happens here, in the output only.
"""
import base64, json, os, re, sys, shutil

SRC = os.environ.get("SRC", "/workspace/nile-final")
OUT = os.environ.get("OUT", "/workspace/nile-disk")

def read(p):
    with open(os.path.join(SRC, p), "r", encoding="utf-8") as f:
        return f.read()

IMPORT_RE = re.compile(r'^import\s*\{([^}]*)\}\s*from\s*["\']([^"\']+)["\'];?[ \t]*$', re.M)
EXPORT_BLOCK_RE = re.compile(r'^export\s*\{([^}]*)\};?[ \t]*$', re.M)
EXPORT_INLINE_RE = re.compile(r'^export\s+(function|const|let|var|class)\s+([A-Za-z_$][\w$]*)', re.M)

def pairs_of(spec):
    out = []
    for part in spec.split(","):
        part = part.strip()
        if not part:
            continue
        if " as " in part:
            a, b = [x.strip() for x in part.split(" as ")]
        else:
            a = b = part
        out.append((a, b))
    return out

def transform(path, src):
    """Return (body, deps, exports)."""
    deps = []
    exports = []
    def imp(m):
        deps.append((m.group(2).lstrip("./"), pairs_of(m.group(1))))
        return ""
    body = IMPORT_RE.sub(imp, src)

    def exp_block(m):
        for a, b in pairs_of(m.group(1)):
            exports.append((a, b))
        return ""
    body = EXPORT_BLOCK_RE.sub(exp_block, body)

    def exp_inline(m):
        exports.append((m.group(2), m.group(2)))
        return m.group(1) + " " + m.group(2)
    body = EXPORT_INLINE_RE.sub(exp_inline, body)
    return body, deps, exports

def collect(entry):
    order, seen, mods = [], set(), {}
    def visit(name):
        if name in seen:
            return
        seen.add(name)
        src = read(name)
        if STRIP_QA and name == "game.js":
            src, cut = strip_qa(src)
            print("qa blocks removed:", cut, file=sys.stderr)
        body, deps, exports = transform(name, src)
        mods[name] = (body, deps, exports)
        for dep, _ in deps:
            visit(dep)
        order.append(name)
    visit(entry)
    return order, mods


STRIP_QA = os.environ.get("STRIP", "0") == "1"

def _stmt_end(src, i):
    """Index just past the statement starting at i (brace/paren and string aware)."""
    depth = 0
    opened = False
    n = len(src)
    while i < n:
        c = src[i]
        if c in "\"'`":
            q = c
            i += 1
            while i < n:
                if src[i] == "\\":
                    i += 2
                    continue
                if src[i] == q:
                    break
                i += 1
            i += 1
            continue
        if c in "([{":
            depth += 1
            opened = True
        elif c in ")]}":
            depth -= 1
            if opened and depth <= 0:
                return i + 1
        elif c == ";" and depth == 0:
            return i + 1
        i += 1
    return n

def strip_qa(src):
    """Neutralise every ?qa hook in a shipped build. Dev builds keep them.

    The gate is what a buyer could ever pull: forcing it false means no debug panel, no
    wave jump, no fps control and no reattach helper can be reached, while the code that
    the game shares with the dev build stays byte-identical. Deleting the blocks outright
    means brace-matching through three.js source, and one wrong cut there breaks a scene,
    which is a worse trade for a paid file.
    """
    a = 'new URLSearchParams(location.search).has("qa")'
    b = 'q.has("qa")'
    n = src.count(a) + src.count(b)
    src = src.replace(a, "false")
    src = src.replace(b, "false")
    return src, n

PAID_BUILD = os.environ.get("PAID", "0") == "1"
def _default_stamp():
    for base in (SRC, os.path.dirname(os.path.abspath(__file__))):
        try:
            with open(os.path.join(base, "version.json"), encoding="utf-8") as f:
                return json.load(f)["v"]
        except Exception:
            pass
    return "dev"
STAMP = os.environ.get("STAMP") or _default_stamp()
STRIP_QA = os.environ.get("STRIP", "0") == "1"

def build_bundle():
    order, mods = collect("game.js")
    parts = ["(function(){", 'var __c={};', 'function __get(n){ if(!__c[n]) __c[n]=__f[n](); return __c[n]; }', 'var __f={};']
    for name in order:
        body, deps, exports = mods[name]
        head = []
        for dep, names in deps:
            binds = ", ".join(a if a == b else "%s: %s" % (a, b) for a, b in names)
            head.append("var {%s} = __get(%s);" % (binds, json.dumps(dep)))
        ret = "{" + ", ".join(a if a == b else "%s: %s" % (b, a) for a, b in exports) + "}"
        parts.append("__f[%s]=function(){" % json.dumps(name))
        parts.append("\n".join(head))
        parts.append(body)
        parts.append("return %s;};" % ret)
    # the entry: play.js, with its dynamic import pointed at the bundled module
    play = read("play.js")
    # No server, so no version.json: the stamp is baked in, which is what the corner badge
    # and the asset URLs quote.
    play = play.replace("new URL(import.meta.url).search", json.dumps("?v=" + STAMP))
    play = re.sub(r"import\('\./game\.js' \+ STAMP\)\.then\(function \(mod\) \{", "Promise.resolve(__get('game.js')).then(function (mod) {", play)
    parts.append(play)
    parts.append("})();")
    js = "\n".join(parts)
    if PAID_BUILD:
        # The paid file is the same build with the free-level stop and the paid switch
        # flipped: the whole ladder, the trial picker and The Long Night.
        assert "var DEMO = true;" in js and "var PAID = false;" in js
        js = js.replace("var DEMO = true;", "var DEMO = false;", 1)
        js = js.replace("var PAID = false;", "var PAID = true;", 1)
    return js

def patch_assets(js):
    """Point the fetch sites at the inlined asset map when it is present."""
    old = 'fetch("./a/" + which + ".zip?v=" + encodeURIComponent("v304-hervoice"))'
    new = 'fetch((window.__NILE_ASSETS && window.__NILE_ASSETS[which + ".zip"]) || ("./a/" + which + ".zip?v=" + encodeURIComponent("v304-hervoice")))'
    assert old in js
    js = js.replace(old, new, 1)
    old2 = 'fetch("./a/music.mp3")'
    new2 = 'fetch((window.__NILE_ASSETS && window.__NILE_ASSETS["music.mp3"]) || "./a/music.mp3")'
    assert old2 in js
    js = js.replace(old2, new2, 1)
    # The guardian is loaded straight through GLTFLoader, which fetches its own URL.
    # Heroine recordings: fetch(HEROINE_SFX[nm]) must hit the inlined map on file://,
    # keyed by basename (heroine-effort.mp3 etc.), or her voice falls back to synth.
    old4 = 'fetch(HEROINE_SFX[nm])'
    new4 = 'fetch((window.__NILE_ASSETS && window.__NILE_ASSETS[HEROINE_SFX[nm].split("/").pop()]) || HEROINE_SFX[nm])'
    assert old4 in js
    js = js.replace(old4, new4, 1)
    old3 = 'loader.load("./a/guardian-v31.glb", function(model) {'
    new3 = 'loader.load((window.__NILE_ASSETS && window.__NILE_ASSETS["guardian-v31.glb"]) || "./a/guardian-v31.glb", function(model) {'
    assert old3 in js
    js = js.replace(old3, new3, 1)
    return js

def write_assets():
    adir = os.path.join(SRC, "a")
    entries = []
    total = 0
    for name in sorted(os.listdir(adir)):
        if not (name.endswith(".zip") or name.endswith(".mp3") or name.endswith(".glb")):
            continue
        with open(os.path.join(adir, name), "rb") as f:
            raw = f.read()
        if name.endswith(".zip"):
            mime = "application/zip"
        elif name.endswith(".glb"):
            mime = "model/gltf-binary"
        else:
            mime = "audio/mpeg"
        b64 = base64.b64encode(raw).decode("ascii")
        entries.append("%s:'data:%s;base64,%s'" % (json.dumps(name), mime, b64))
        total += len(b64)
    js = "window.__NILE_ASSETS={" + ",\n".join(entries) + "};"
    with open(os.path.join(OUT, "assets.js"), "w", encoding="utf-8") as f:
        f.write(js)
    return total

def main():
    os.makedirs(OUT, exist_ok=True)
    bundle = patch_assets(build_bundle())
    with open(os.path.join(OUT, "bundle.js"), "w", encoding="utf-8") as f:
        f.write(bundle)

    html = read("index.html")
    css = read("play.css")
    # stylesheet inlined
    html = html.replace('<link rel="stylesheet" href="./play.css">', "<style>\n" + css + "\n</style>")
    # The intro gate keeps its own small controller; the game itself arrives as the two
    # classic scripts below it, which is what makes the page work from a file:// path.
    tail = """<script src="./assets.js"></script>
<script src="./bundle.js"></script>
<script>
  // Intro gate for the offline build: the same poster, tap and skip, and the gate stays up
  // showing Preparing the arena until the title panel is really on screen. The game script
  // above has already started itself, so there is no module to load here.
  const KEY='sons-of-nile-intro-seen';
  const intro=document.getElementById('intro'),video=document.getElementById('introVideo');
  const tap=document.getElementById('tapBegin'),skip=document.getElementById('skipIntro'),watch=document.getElementById('watchIntro');
  const force=new URLSearchParams(location.search).has('intro');
  let gateStart=Date.now();
  function titleReady(){
    if(Date.now()-gateStart>20000)return true;
    const retry=document.getElementById('loadRetryBtn');
    if(retry && !retry.classList.contains('hidden'))return true;
    const t=document.getElementById('titlePanel');
    const laidOut=!!(t && !t.classList.contains('hidden') && t.getBoundingClientRect().height>40);
    return laidOut && !!window.__nileReady;
  }
  function revealWhenReady(){
    if(!titleReady()){setTimeout(revealWhenReady,120);return;}
    intro.classList.remove('loading');
    intro.classList.add('gone');
    setTimeout(()=>{intro.style.display='none';},600);
  }
  function finishIntro(){
    gateStart=Date.now();
    try{localStorage.setItem(KEY,'1')}catch(e){}
    try{video.pause()}catch(e){}
    watch.style.display='none';
    intro.classList.add('loading');
    revealWhenReady();
  }
  tap.addEventListener('click',()=>{intro.classList.add('playing');video.currentTime=0;video.play().catch(()=>intro.classList.remove('playing'));});
  skip.addEventListener('click',finishIntro);
  video.addEventListener('ended',finishIntro);
  video.addEventListener('error',finishIntro);
  watch.addEventListener('click',()=>{intro.style.display='flex';intro.classList.remove('gone','playing');watch.style.display='none';});
  let seen=false;try{seen=localStorage.getItem(KEY)==='1'}catch(e){}
  if(seen&&!force){gateStart=Date.now();intro.classList.add('loading');watch.style.display='none';revealWhenReady();}
</script>
"""
    html = re.sub(r'<script type="module">.*?</script>', tail, html, flags=re.S)
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)
    # media the page loads directly
    for name in ("intro.mp4", "intro-poster.jpg"):
        src = os.path.join(SRC, name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(OUT, name))

    assets_bytes = write_assets()
    sizes = {n: os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT)}
    print(json.dumps({"files": sizes, "total_mb": round(sum(sizes.values()) / 1048576, 1)}))

if __name__ == "__main__":
    main()
