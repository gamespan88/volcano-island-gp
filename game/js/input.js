// input.js — keyboard state for the player car and the screen controls.
// One job: turn physical keys into a plain state object the rest of the game reads.

const keys = new Set();

const TRACKED = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'Enter', 'KeyR', 'KeyM',
]);

export function createInput() {
  addEventListener('keydown', (e) => {
    if (TRACKED.has(e.code)) e.preventDefault();
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  return {
    get up() { return keys.has('ArrowUp') || keys.has('KeyW'); },
    get down() { return keys.has('ArrowDown') || keys.has('KeyS'); },
    get left() { return keys.has('ArrowLeft') || keys.has('KeyA'); },
    get right() { return keys.has('ArrowRight') || keys.has('KeyD'); },
    get drift() { return keys.has('Space'); },
    get confirm() { return keys.has('Enter'); },
    get restart() { return keys.has('KeyR'); },
    get mute() { return keys.has('KeyM'); },
    clearConfirm() { keys.delete('Enter'); },
  };
}
