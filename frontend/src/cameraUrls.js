// Adresy obrazów kamery w jednym miejscu. W trybie mock (npm run dev:mock) <img> nie przechodzi przez mockRequest,
// więc zamiast /camera/* pokazujemy statyczny obrazek z public/.
const MOCK = import.meta.env.VITE_USE_MOCKS === '1';
const img = `${import.meta.env.BASE_URL}mock-camera.svg`;
export const SNAP = MOCK ? img : '/camera/snapshot';
export const STREAM = MOCK ? img : '/camera/stream';
