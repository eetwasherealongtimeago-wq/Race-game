// Third-party work used in the game, with the terms it is used under.
export const MODEL_AUTHOR = { name: 'Ddiaz Design', url: 'https://sketchfab.com/ddiaz-design' };
const NC = ['CC BY-NC-SA 4.0', 'https://creativecommons.org/licenses/by-nc-sa/4.0/'];
const BY = ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'];
// car id -> original title, Sketchfab page, licence
export const MODEL_CREDITS = [
  ['polo_wrc', '2015 Volkswagen Polo R WRC', '2015-volkswagen-polo-r-wrc-d57694d382bc49d5b53ff470ce001219', NC],
  ['sport_quattro', '1984 Audi Sport quattro', '1984-audi-sport-quattro-a2e98736245448afa807a2b5cabe05c7', NC],
  ['impreza_22b', '1998 Subaru Impreza 22B STi', '1998-subaru-impreza-22b-sti-69fcc7e96cc74acc90daa03b0c133ea4', NC],
  ['mini_cooper_s', '1965 Austin Mini Cooper S', '1965-austin-mini-cooper-s-8b063519ced9423db1210bb2423c7d2a', NC],
  ['hoggar', '2003 Peugeot Hoggar Concept', '2003-peugeot-hoggar-concept-2d0c8687c9ec4cc8ba3b282d1185f095', NC],
  ['ranger_dakar', '2014 Ford Ranger Dakar', '2014-ford-ranger-dakar-739f100ec9484ff987ec326f11217ea6', NC],
  ['rx7_fd', '2002 Mazda RX-7 Spirit R Type A (FD)', '2002-mazda-rx-7-spirit-r-type-a-fd-60b2b5e9f5ce45cbb41832793d0e0e68', NC],
  ['ae86', '1985 Toyota Sprinter Trueno AE86 Project D', '1985-toyota-sprinter-trueno-ae86-project-d-1a53966c790c4784bbdbcf1b130ccc8a', NC],
  ['m3_e30', '1988 BMW M3 Evolution II (E30)', '1988-bmw-m3-evolution-ii-e30-9099df483850404a8cf94529b3df148b', NC],
  ['golf_gti', '1976 Volkswagen Golf GTI Mk1', '1976-volkswagen-golf-gti-mk1-1fc46cb37bd748e3bb9355fcedaf3817', NC],
  ['p919', '2015 Porsche 919 Hybrid LMP1-H', '2015-porsche-919-hybrid-lmp1-h-daf65582e2374ee9acb968eac5182722', NC],
  ['gt1_98', '1998 Porsche 911 GT1', '1998-porsche-911-gt1-5b2522aed6584793aa1bc13d135ac57e', NC],
  ['cobra427', '1965 AC Shelby 427 Cobra', '1965-ac-shelby-427-cobra-52245170145d412795cb5a3fa2c0835c', NC],
  ['miura', '1968 Lamborghini Miura P400', '1968-lamborghini-miura-p400-d11a4c26add347d9b1b40ae0812fd83d', NC],
  ['beetle', '1968 Volkswagen Beetle', '1968-volkswagen-beetle-969a477451ee40bb8e715ec0907d187e', NC],
  ['express_van', '2003 Chevrolet Express GMC Savana 2500 Cargo Van', '2003-chevrolet-express-gmc-savana-2500-cargo-van-ed2a0b37a01e4e51ba5b82c35d4a9dae', BY],
].map(([id, title, slug, [lic, licUrl]]) => ({ id, title, url: 'https://sketchfab.com/3d-models/' + slug, lic, licUrl }));

export const TEXTURES = ['Asphalt Track', 'Road Damaged', 'Gravel Road', 'Gravel Stones', 'Brown Mud Leaves 01', 'Forrest Ground 01', 'Forest Leaves 02', 'Leafy Grass', 'Sparse Grass', 'Aerial Grass Rock', 'Rock Face 03', 'Pine Bark', 'Concrete Floor 02'];

export const SOFTWARE = [
  ['three.js', 'MIT licence', 'https://threejs.org'],
  ['Barlow and Barlow Condensed by Jeremy Tribby', 'SIL Open Font Licence 1.1', 'https://fonts.google.com/specimen/Barlow'],
];
