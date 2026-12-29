// SPDX-License-Identifier: GPL-3.0-or-later
// The elements. Each line: symbol, name, mass (u), covalent radius and van der Waals radius (Å),
// electronegativity (Pauling), the colour of Jmol, a softer colour that reads better on white paper, and
// m (metal), s (in between) or n (non-metal).
// Covalent radii: Cordero et al., Dalton Trans. 2832 (2008). Van der Waals radii: Alvarez, Dalton Trans. 42, 8617 (2013).
const TABLE = `
H Hydrogen 1.008 0.31 1.20 2.20 ffffff e4eaec n
He Helium 4.0026 0.28 1.43 0.00 d9ffff b7d9d9 n
Li Lithium 6.94 1.28 2.12 0.98 cc80ff bb82e4 m
Be Beryllium 9.01218 0.96 1.98 1.57 c2ff00 b4dc69 m
B Boron 10.81 0.84 1.91 2.04 ffb5b5 eda08a s
C Carbon 12.011 0.76 1.77 2.55 909090 626d72 n
N Nitrogen 14.007 0.71 1.66 3.04 3050f8 5b7fe3 n
O Oxygen 15.999 0.66 1.50 3.44 ff0d0d df4b3a n
F Fluorine 18.9984 0.57 1.46 3.98 90e050 8cc961 n
Ne Neon 20.1797 0.58 1.58 0.00 b3e3f5 9fcbdb n
Na Sodium 22.9898 1.66 2.50 0.93 ab5cf2 a070d2 m
Mg Magnesium 24.305 1.41 2.51 1.31 8aff00 99d972 m
Al Aluminium 26.9815 1.21 2.25 1.61 bfa6a6 b39c9c m
Si Silicon 28.085 1.11 2.19 1.90 f0c8a0 d7a877 s
P Phosphorus 30.9738 1.07 1.90 2.19 ff8000 e68139 n
S Sulfur 32.06 1.05 1.89 2.58 ffff30 f7d038 n
Cl Chlorine 35.45 1.02 1.82 3.16 1ff01f 78cd72 n
Ar Argon 39.948 1.06 1.83 0.00 80d1e3 76bfcf n
K Potassium 39.0983 2.03 2.73 0.82 8f40d4 8c5dbe m
Ca Calcium 40.078 1.76 2.62 1.00 3dff00 86d779 m
Sc Scandium 44.9559 1.70 2.58 1.36 e6e6e6 cbcbcb m
Ti Titanium 47.867 1.60 2.46 1.54 bfc2c7 a7b1ba m
V Vanadium 50.9415 1.53 2.42 1.63 a6a6ab 9e9ea2 m
Cr Chromium 51.9961 1.39 2.45 1.66 8a99c7 8694be m
Mn Manganese 54.938 1.39 2.45 1.55 9c7ac7 9a7bc1 m
Fe Iron 55.845 1.32 2.44 1.83 e06633 d7693d m
Co Cobalt 58.9332 1.26 2.40 1.88 f090a0 df8896 m
Ni Nickel 58.6934 1.24 2.40 1.91 50d050 67bd64 m
Cu Copper 63.546 1.32 2.38 1.90 c88033 c17f3b m
Zn Zinc 65.38 1.22 2.39 1.65 7d80b0 7f82ae m
Ga Gallium 69.723 1.22 2.32 1.81 c28f8f b98a8a m
Ge Germanium 72.63 1.20 2.29 2.01 668f8f 6a8f8f s
As Arsenic 74.9216 1.19 1.88 2.18 bd80e3 b47dd7 s
Se Selenium 78.971 1.20 1.82 2.55 ffa100 ee9b36 n
Br Bromine 79.904 1.20 1.86 2.96 a62929 b5433f n
Kr Krypton 83.798 1.16 2.25 3.00 5cb8d1 5baec4 n
Rb Rubidium 85.4678 2.20 3.21 0.82 702eb0 8055b6 m
Sr Strontium 87.62 1.95 2.84 0.95 00ff00 81d67a m
Y Yttrium 88.9058 1.90 2.75 1.22 94ffff 80e1e1 m
Zr Zirconium 91.224 1.75 2.52 1.33 94e0e0 85caca m
Nb Niobium 92.9064 1.64 2.56 1.60 73c2c9 6db5bb m
Mo Molybdenum 95.95 1.54 2.45 2.16 54b5b5 4db1b6 m
Tc Technetium 97.9072 1.47 2.44 1.90 3b9e9e 449c9c m
Ru Ruthenium 101.07 1.46 2.46 2.20 248f8f 369191 m
Rh Rhodium 102.906 1.42 2.44 2.28 0a7d8c 2a8391 m
Pd Palladium 106.42 1.39 2.15 2.20 006985 2c7993 m
Ag Silver 107.868 1.45 2.53 1.93 c0c0c0 b0b0b0 m
Cd Cadmium 112.414 1.44 2.49 1.69 ffd98f e3c17e m
In Indium 114.818 1.42 2.43 1.78 a67573 a57876 m
Sn Tin 118.71 1.39 2.42 1.96 668080 6c8484 m
Sb Antimony 121.76 1.39 2.47 2.05 9e63b5 9f68b4 s
Te Tellurium 127.6 1.38 1.99 2.10 d47a00 cc7a1e s
I Iodine 126.904 1.39 2.04 2.66 940094 9c499a n
Xe Xenon 131.293 1.40 2.06 2.60 429eb0 499bab n
Cs Caesium 132.905 2.44 3.48 0.79 57178f 8055b6 m
Ba Barium 137.327 2.15 3.03 0.89 00c900 61b55b m
La Lanthanum 138.905 2.07 2.98 1.10 70d4ff 67c1e8 m
Ce Cerium 140.116 2.04 2.88 1.12 ffffc7 d5d5a3 m
Pr Praseodymium 140.908 2.03 2.92 1.13 d9ffc7 bbddab m
Nd Neodymium 144.242 2.01 2.95 1.14 c7ffc7 aee0ae m
Pm Promethium 144.913 1.99 0.00 1.13 a3ffc7 8ee1af m
Sm Samarium 150.36 1.98 2.90 1.17 8fffc7 7de2af m
Eu Europium 151.964 1.98 2.87 1.20 61ffc7 54e3b0 m
Gd Gadolinium 157.25 1.96 2.83 1.20 45ffc7 41e3b1 m
Tb Terbium 158.925 1.94 2.79 1.10 30ffc7 3de2b2 m
Dy Dysprosium 162.5 1.92 2.87 1.22 1fffc7 3be2b2 m
Ho Holmium 164.93 1.92 2.81 1.23 00ff9c 5fdd98 m
Er Erbium 167.259 1.89 2.83 1.24 00e675 5ccb7f m
Tm Thulium 168.934 1.90 2.79 1.25 00d452 5bbe6c m
Yb Ytterbium 173.054 1.87 2.80 1.10 00bf38 53b05b m
Lu Lutetium 174.967 1.87 2.74 1.27 00ab24 4aa34c m
Hf Hafnium 178.49 1.75 2.63 1.30 4dc2ff 4cb4ec m
Ta Tantalum 180.948 1.70 2.53 1.50 4da6ff 4f9ff0 m
W Tungsten 183.84 1.62 2.57 2.36 2194d6 4a90c2 m
Re Rhenium 186.207 1.51 2.49 1.90 267dab 3782ad m
Os Osmium 190.23 1.44 2.48 2.20 266696 3b74a1 m
Ir Iridium 192.217 1.41 2.41 2.20 175487 3e73a3 m
Pt Platinum 195.084 1.36 2.29 2.28 d0d0e0 bbbbc9 m
Au Gold 196.967 1.36 2.32 2.54 ffd123 e3bc34 m
Hg Mercury 200.592 1.32 2.45 2.00 b8b8d0 aaaac0 m
Tl Thallium 204.38 1.45 2.47 1.62 a6544d aa5e57 m
Pb Lead 207.2 1.46 2.60 2.33 575961 6c6e76 m
Bi Bismuth 208.98 1.48 2.54 2.02 9e4fb5 9f5ab4 m
Po Polonium 208.982 1.40 0.00 2.00 ab5c00 ae6521 m
At Astatine 209.987 1.50 0.00 2.20 754f45 89655b n
Rn Radon 222.018 1.50 0.00 2.20 428296 4d8698 n
Fr Francium 223.02 2.60 0.00 0.70 420066 8555ad m
Ra Radium 226.025 2.21 0.00 0.90 007d00 2f842b m
Ac Actinium 227.028 2.15 2.80 1.10 70abfa 6ca2ea m
Th Thorium 232.038 2.06 2.93 1.30 00baff 1dafee m
Pa Protactinium 231.036 2.00 2.88 1.50 00a1ff 339ceb m
U Uranium 238.029 1.96 2.71 1.38 008fff 3e90e4 m
Np Neptunium 237.048 1.90 2.82 1.36 0080ff 4386de m
Pu Plutonium 244.064 1.87 2.81 1.28 006bff 447ad5 m
Am Americium 243.061 1.80 2.83 1.30 545cf2 616fd1 m
Cm Curium 247.07 1.69 3.05 1.30 785ce3 7b6bd0 m
Bk Berkelium 247.07 2.00 3.40 1.30 8a4fe3 8866c9 m
Cf Californium 251.08 2.00 3.05 1.30 a136d4 985cb9 m
Es Einsteinium 252.083 2.00 2.70 1.30 b31fd4 a15bb4 m
Fm Fermium 257.095 2.00 0.00 1.30 b31fba a454a7 m
Md Mendelevium 258.098 2.00 0.00 1.30 b30da6 a54e9a m
No Nobelium 259.101 2.00 0.00 1.30 bd0d87 b04a87 m
Lr Lawrencium 262.11 2.00 0.00 1.30 c70066 b84870 m
Rf Rutherfordium 267.122 2.00 0.00 0.00 cc0059 bc4967 m
Db Dubnium 268.126 2.00 0.00 0.00 d1004f bf4a61 m
Sg Seaborgium 271.134 2.00 0.00 0.00 d90045 c34e5b m
Bh Bohrium 270.133 2.00 0.00 0.00 e00038 c65156 m
Hs Hassium 269.134 2.00 0.00 0.00 e6002e c95452 m
Mt Meitnerium 278.156 2.00 0.00 0.00 eb0026 cb5651 m
Ds Darmastadtium 281.165 2.00 0.00 0.00 e61a40 cb555a m
Rg Roentgenium 281.166 2.00 0.00 0.00 e61a40 cb555a m
Cn Copernicium 285.177 2.00 0.00 0.00 e61a40 cb555a m
Nh Nihonium 286.182 2.00 0.00 0.00 e61a40 cb555a m
Fl Flerovium 289.19 2.00 0.00 0.00 e61a40 cb555a m
Mc Moscovium 289.194 2.00 0.00 0.00 e61a40 cb555a m
Lv Livermorium 293.204 2.00 0.00 0.00 e61a40 cb555a m
Ts Tennessine 293.208 2.00 0.00 0.00 e61a40 cb555a n
Og Oganesson 294.214 2.00 0.00 0.00 e61a40 cb555a n`;

/** Element data by symbol: {Z, name, mass, cov, vdw, en, jmol, soft, kind} */
export const ELEMENTS = {};
TABLE.trim().split('\n').forEach((line, i) => {
  const [s, name, mass, cov, vdw, en, jmol, soft, kind] = line.split(' ');
  ELEMENTS[s] = { Z: i + 1, name, mass: +mass, cov: +cov, vdw: +vdw || +cov + .8, en: +en || 2, jmol: '#' + jmol, soft: '#' + soft, kind };
});
// An unknown atom, for example an empty site: drawn in grey.
ELEMENTS.X = { Z: 0, name: 'Unknown', mass: 0, cov: 1.2, vdw: 2, en: 2, jmol: '#9aa5a8', soft: '#9aa5a8', kind: 'n' };
export const SYMBOLS = Object.keys(ELEMENTS).filter(s => s !== 'X');
export const isMetal = s => ELEMENTS[s].kind === 'm';

/** The element in a label or type symbol of a file: Mo1 -> Mo, S2- -> S, O1A -> O, Ow -> O, D -> H. null if there is none. */
export function elementOf(text) {
  const m = /^\s*([A-Za-z])([A-Za-z]?)/.exec(text ?? '');
  if (!m) return null;
  const one = m[1].toUpperCase(), two = one + m[2].toLowerCase();
  return two !== 'X' && ELEMENTS[two] ? two : one !== 'X' && ELEMENTS[one] ? one : one === 'D' ? 'H' : null;
}
