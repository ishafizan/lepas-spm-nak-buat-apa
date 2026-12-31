// Distances and "which state is this in", worked out on the student's own device. No page code here.
const RAD = Math.PI / 180;

// Straight-line distance in km between two [longitude, latitude] points
export function km([x1, y1], [x2, y2]) {
  const a = Math.sin((y2 - y1) * RAD / 2) ** 2 + Math.cos(y1 * RAD) * Math.cos(y2 * RAD) * Math.sin((x2 - x1) * RAD / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function inside([x, y], ring) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) yes = !yes;
  }
  return yes;
}

// The state a point is in. The outlines are simplified, so on a coast use the nearest school's state.
// "" when the point is not in Malaysia: outside every outline and over 40 km from any school.
export function stateAt(point, states, schools) {
  // in an odd number of rings: a hole, such as Kuala Lumpur in Selangor, is a ring of its own
  const found = Object.entries(states).find(([, rings]) => rings.filter((ring) => inside(point, ring)).length % 2);
  if (found) return found[0];
  const near = nearest(point, schools, 1)[0];
  return near && near.km <= 40 ? near.school.state : "";
}

// schools: [{ at, state, ... }]
export const nearest = (point, schools, n) => schools.map((school) => ({ school, km: km(point, school.at) }))
  .sort((a, b) => a.km - b.km).slice(0, n);

// Longitude and latitude to map units. Sabah, Sarawak and Labuan are drawn closer to the Peninsula to save space.
export const project = ([lon, lat]) => [(lon - (lon > 107 ? 3.6 : 0) - 99.5) * 100, (7.6 - lat) * 100];

// [x, y, width, height] around some outlines, with a margin
export function box(rings, margin = 0.06) {
  const points = rings.flat().map(project), xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)], [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y], pad = Math.max(w, h) * margin;
  return [x - pad, y - pad, w + 2 * pad, h + 2 * pad];
}
