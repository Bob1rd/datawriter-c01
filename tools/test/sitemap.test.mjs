// The zoom view's projection: longitude and latitude to the unit Web Mercator square.
//   node tools/test/sitemap.test.mjs
import { createRequire } from 'node:module';
const { world, SITE_Z } = createRequire(import.meta.url)('../../extension/sitemap.js');

const fails = [];
const near = (what, got, want, tol = 1e-6) => { if (Math.abs(got - want) > tol) fails.push(`${what}: got ${got}, want ${want}`); };
near('equator, prime meridian x', world(0, 0)[0], 0.5);
near('equator, prime meridian y', world(0, 0)[1], 0.5);
near('date line x', world(180, 0)[0], 1);
near('north is up', world(0, 60)[1] < world(0, 30)[1] ? 1 : 0, 1);
// Tile 4/5/6 at zoom 4 holds Greensburg, Indiana (39.3766, -85.5201): a check against the tiling scheme.
const [x, y] = world(-85.5201, 39.3766);
near('tile column at zoom 4', Math.floor(x * 16), 4);
near('tile row at zoom 4', Math.floor(y * 16), 6);
// The fly-in never ends closer than the tracker's confidence in the location supports.
if (!(SITE_Z.exact > SITE_Z.approximate && SITE_Z.approximate > SITE_Z.uncertain)) fails.push('closer zoom for a surer location');
if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
console.log('ok: site view projection');
