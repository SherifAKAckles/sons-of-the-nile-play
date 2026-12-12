import { initGame } from './game.js';

const stage = document.getElementById('nile');
stage.dataset.edition = 'inkwash';

function fitStage() {
  stage.querySelector('.nile-wrap')?.classList.toggle('short', stage.clientHeight < 470);
}

try {
  initGame(stage);
  fitStage();
  new ResizeObserver(fitStage).observe(stage);
} catch (error) {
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
