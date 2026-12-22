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
  ['civic_ek9', '2000 Honda Civic Type R EK9', '2000-honda-civic-type-r-ek9-4012706636b843d49ad3974af8fba593', NC],
  ['datsun_240z', '1972 Datsun 240Z', '1972-datsun-240z-431cf55812c9418da01b817ef2dcaf97', NC],
  ['s14', '1997 Nissan 200SX (S14)', '1997-nissan-200sx-s14-24d0e3561d6542459d7508ce4a29141e', NC],
  ['elise_s', '2004 Lotus Elise S', '2004-lotus-elise-s-6cc7380fe5f947b1b7230e99c24e0e74', NC],
  ['clio_v6', '2003 Renault Clio V6 Renault Sport', '2003-renault-clio-v6-renault-sport-75ac0f329c3b4396906be58636581a10', NC],
  ['delta_evo', '1994 Lancia Delta HF Integrale Evo 2', '1994-lancia-delta-hf-integrale-evo-2-227eb681355d468d96726b419adaf519', NC],
  ['evo6', '1999 Mitsubishi Lancer Evolution 6 Tommi Makinen', '1999-mitsubishi-lancer-evolution-6-tommi-makinen-7e79b3c0e62d43b0b59d1ad80016ddcc', NC],
  ['m3_e46', '2005 BMW M3 (E46)', '2005-bmw-m3-e46-50549fe15a294acd8a8340988a943eae', NC],
  ['focus_rs', '2009 Ford Focus RS', '2009-ford-focus-rs-e5ac89b1a35f46ac89874282e780fb60', NC],
  ['supra', '1994 Toyota Supra SZ-R MK IV', '1994-toyota-supra-sz-r-mk-iv-6d7c991bd14542de85ea31b6233b859d', NC],
  ['nsx_r', '1992 Honda NSX-R', '1992-honda-nsx-r-a21edb35a7714774a10b74642e815ca2', NC],
  ['viper_gts', '1996 Dodge Viper GTS', '1996-dodge-viper-gts-0ac4113fd996448bbc691343d0e044e0', NC],
  ['gt2_993', '1995 Porsche 911 GT2 (993)', '1995-porsche-911-gt2-993-2b3843db0f784ab0a8702f6361d16d2a', NC],
  ['f40', '1987 Ferrari F40', '1987-ferrari-f40-80b0cdeb364b4223a006f3be12f16dc4', BY],
  ['ford_gt', '2006 Ford GT Heritage Edition', '2006-ford-gt-heritage-edition-3457abba9ea14cc2baaf543c85605fe6', NC],
  ['xsara_wrc', '2005 Citroen Xsara WRC Sébastien Loeb', '2005-citroen-xsara-wrc-sebastien-loeb-edd3efd463b24035aa231de33ed59aaa', NC],
  ['boss_302', '1969 Ford Mustang Boss 302', '1969-ford-mustang-boss-302-4f5c06d79aeb483480641f8135fb20f8', NC],
  ['huracan', '2015 Lamborghini Huracan LP610-4', '2015-lamborghini-huracan-lp610-4-6857c07260714cbbbb3b4b1d7087604f', NC],
  ['amg_gtr', '2017 Mercedes-Benz AMG GT R', '2017-mercedes-benz-amg-gt-r-0906f147cd7d4b8d89fabe18cf478f89', NC],
  ['mclaren_720s', '2017 McLaren 720S', '2017-mclaren-720s-738727995dd7489086975659fe852637', BY],
  ['gt_one', '1998 Toyota GT-One Road Version (TS020)', '1998-toyota-gt-one-road-version-ts020-6d367d7d27b54ab180a4c277e27e2bd7', NC],
  ['f355', '1994 Ferrari F355 Berlinetta', '1994-ferrari-f355-berlinetta-b2207d1e115940beb4e25f83987a6192', NC],
  ['e_type', '1963 Jaguar E-Type (XK-E) Series 1 4.2', '1963-jaguar-e-type-xk-e-series-1-42-d526aafcb857434284b1a432993a77cf', NC],
  ['r34', '2002 Nissan Skyline R34 GT-R', '2002-nissan-skyline-r34-gt-r-bb7b67852aee412eacc9c97270886a50', NC],
  ['carrera_gt', '2004 Porsche Carrera GT', '2004-porsche-carrera-gt-a43be10ac0174dc0a35984c2d41d4058', NC],
  ['gt3_992', '2022 Porsche 911 GT3 (992)', '2022-porsche-911-gt3-992-ba01afbaf32846e598db315be3507db3', NC],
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
