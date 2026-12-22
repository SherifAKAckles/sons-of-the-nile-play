// The game module is loaded with the build stamp on its URL; see the note below.

const stage = document.getElementById('nile');
stage.dataset.edition = 'inkwash';

function fitStage() {
  stage.querySelector('.nile-wrap')?.classList.toggle('short', stage.clientHeight < 470);
}

function fail(error) {
  console.error(error);
  stage.classList.add('nile-unavailable');
  const message = document.createElement('p');
  message.textContent = 'The arena could not start. Check that WebGL is enabled and try again.';
  if (new URLSearchParams(location.search).has('qa')) message.textContent += ' ' + String(error);
  const retry = document.createElement('button');
  retry.textContent = 'Reload game';
  retry.onclick = () => location.reload();
  stage.replaceChildren(message, retry);
}

// The build stamp rides on this module's URL (index.html puts it there), and it is
// handed on to the game for the same reason: without it the browser would keep the
// previous game.js for up to ten minutes after a deployment.
const STAMP = new URL(import.meta.url).search;
// The stamp is the only thing that makes a deploy serve fresh files. Hand it to the game so
// the corner badge can quote the build that is actually running instead of a string someone
// typed months ago.
window.__nileStamp = STAMP.replace(/^\?v=/, "") || "dev";

import('./game.js' + STAMP).then(function (mod) {
  try {
    mod.initGame(stage);
    fitStage();
    new ResizeObserver(fitStage).observe(stage);
  } catch (error) {
    fail(error);
  }
}).catch(fail);
