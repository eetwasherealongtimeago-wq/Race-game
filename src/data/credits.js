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
  ['mclaren_f1', '1993 McLaren F1', '1993-mclaren-f1-e65078da5526496e958e0556917961a9', BY],
  ['laferrari', '2014 Ferrari LaFerrari', '2014-ferrari-laferrari-8b46fa49718647de846387ef4c1e95b3', NC],
  ['porsche_918', '2015 Porsche 918 Spyder', '2015-porsche-918-spyder-f6d03ef13bf243c8b632ca7bacd8c0f3', NC],
  ['mclaren_p1', '2014 McLaren P1', '2014-mclaren-p1-bdf89a13ec0b48beb698f7b658073d2a', BY],
  ['jesko', '2020 Koenigsegg Jesko', '2020-koenigsegg-jesko-c657f51fb0db43e38fea172dfa385287', BY],
  ['chiron_ss', '2022 Bugatti Chiron Super Sport', '2022-bugatti-chiron-super-sport-6a7520f6853f433eb200ed10fef96f94', NC],
  ['valkyrie', '2022 Aston Martin Valkyrie Spider', '2022-aston-martin-valkyrie-spider-7b09a2f8593346a5be90e8956e0fe952', NC],
].map(([id, title, slug, [lic, licUrl]]) => ({ id, title, url: 'https://sketchfab.com/3d-models/' + slug, lic, licUrl, author: MODEL_AUTHOR }));

// Group C cars by a second author
export const GROUPC_AUTHOR = { name: 'Tyler_Dave', url: 'https://sketchfab.com/Tyler_Dave' };
MODEL_CREDITS.push(...[
  ['porsche_962c', '1989 Porsche 962C Takefuji', '1989-porsche-962c-takefuji-01f3b16009ce41ce91fe1b535500c1ba'],
  ['sauber_c9', '1987 Mercedes Sauber C9', '1987-mercedes-sauber-c9-ab1c5aa277be4d47802461a9ceb5f969'],
  ['jaguar_xjr9', '1988 Jaguar XJR-9', '1988-jaguar-xjr-9-08b5a3f6809640e9bcda62ffdebe01eb'],
  ['mazda_787b', '1991 Mazda 787B', '1991-mazda-787b-075ef733431b4bf0851779f4dab7d809'],
  ['nissan_r89c', '1989 Nissan R89C LM', '1989-nissan-r89c-lm-c8268c7976ae4bca9192210c68709f8f'],
].map(([id, title, slug]) => ({ id, title, url: 'https://sketchfab.com/3d-models/' + slug, lic: BY[0], licUrl: BY[1], author: GROUPC_AUTHOR })));

export const TEXTURES = ['Asphalt Track', 'Road Damaged', 'Gravel Road', 'Gravel Stones', 'Brown Mud Leaves 01', 'Forrest Ground 01', 'Forest Leaves 02', 'Leafy Grass', 'Sparse Grass', 'Aerial Grass Rock', 'Rock Face 03', 'Pine Bark', 'Concrete Floor 02'];

export const SOFTWARE = [
  ['three.js', 'MIT licence', 'https://threejs.org'],
  ['Barlow and Barlow Condensed by Jeremy Tribby', 'SIL Open Font Licence 1.1', 'https://fonts.google.com/specimen/Barlow'],
];
