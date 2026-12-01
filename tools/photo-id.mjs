// The id a person's portrait is filed under in extension/data/photos/<xx>.js:
//   <state>-<"state" | county | place>-<name>, lower case, everything but letters and digits made a hyphen.
//   "ky", "Hancock County", "Kasey Emmick"  ->  ky-hancock-county-kasey-emmick
//   "ky", "Louisville", "Jeff O'Brien"       ->  ky-louisville-jeff-o-brien
// A municipality's scope is its place name alone (the part after the bar in "County|Place").
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const photoId = (state, scope, name) => `${String(state).toLowerCase()}-${slug(scope)}-${slug(name)}`;
