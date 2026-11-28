const MAP_URL = new URL('./assets/world.svg', import.meta.url).href;

export async function drawMap(root) {
  let mapSvg = '';
  const res = await fetch(MAP_URL);
  if (res.ok) mapSvg = await res.text();
  root.innerHTML = mapSvg;
}
