import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

// jsdom nie implementuje showModal()/close() w <dialog>: udajemy je przez atrybut open
HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };

// jsdom nie ma PointerEvent: bez niego zdarzenia wskaźnika tracą współrzędne (clientX)
if (!window.PointerEvent) window.PointerEvent = class PointerEvent extends MouseEvent {};