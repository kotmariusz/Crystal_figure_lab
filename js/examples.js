// SPDX-License-Identifier: GPL-3.0-or-later
// The crystals that come with the page: name of the file in examples/, name on the page, where the numbers come from, and a
// page that shows them. The last one is a whole figure, with a file name of its own.
import { fileText } from './site.js';

const AMS = 'https://rruff.info/AMS/minerals/', LAB = 'https://kotmariusz.github.io/GPAW_band_structure_lab/';
export const EXAMPLES = [
  ['mos2_2h', '2H-MoS₂', 'Position of sulfur: A. Blumberg, U. Keshet, I. Zaltsman, O. Hod, arXiv:1205.3794', 'https://arxiv.org/abs/1205.3794'],
  ['mos2_3r', '3R-MoS₂', 'B. Schönfeld, J. J. Huang, S. C. Moss, Acta Cryst. B 39, 404 (1983)', AMS + 'Molybdenite'],
  ['mos2_layer', 'MoS₂, one layer', 'As in the Band structure lab', LAB],
  ['graphene', 'Graphene', 'As in the Band structure lab', LAB],
  ['graphite', 'Graphite', 'P. Trucano, R. Chen, Nature 258, 136 (1975)', AMS + 'Graphite'],
  ['bi2se3', 'Bi₂Se₃', 'S. Nakajima, J. Phys. Chem. Solids 24, 479 (1963)', 'https://rruff.info/AMS/CIF_text_files/16444_cif.txt'],
  ['black_phosphorus', 'Black phosphorus', 'L. Cartz, S. R. Srinivasa, R. J. Riedner, J. D. Jorgensen, T. G. Worlton, J. Chem. Phys. 71, 1718 (1979)', AMS + 'Phosphorus'],
  ['silicon', 'Silicon', 'CODATA 2018, lattice parameter of silicon', 'https://physics.nist.gov/cuu/pdf/xray_2018.pdf'],
  ['nacl', 'Rock salt, NaCl', 'D. Walker, P. K. Verma, L. M. D. Cranswick, R. L. Jones, S. M. Clark, S. Buhre, Am. Mineral. 89, 204 (2004)', AMS + 'Halite'],
  ['srtio3', 'Perovskite, SrTiO₃', 'R. H. Mitchell, A. R. Chakhmouradian, P. M. Woodward, Phys. Chem. Miner. 27, 583 (2000)', AMS + 'Tausonite'],
  ['tio2_rutile', 'Rutile, TiO₂', 'R. J. Swope, J. R. Smyth, A. C. Larson, Am. Mineral. 80, 448 (1995)', AMS + 'Rutile'],
  ['quartz', 'Quartz, SiO₂', 'S. M. Antao, I. Hassan, J. Wang, P. L. Lee, B. H. Toby, Can. Mineral. 46, 1501 (2008)', AMS + 'Quartz'],
  ['figure', 'A whole figure: graphite with a chart', 'The bands of one layer with t = 2.8 eV between neighbours: A. H. Castro Neto, F. Guinea, N. M. R. Peres, K. S. Novoselov, A. K. Geim, Rev. Mod. Phys. 81, 109 (2009)', 'https://doi.org/10.1103/RevModPhys.81.109', 'graphite_figure.json']
];
/** Where the file of an example is */
export const examplePath = id => 'examples/' + (EXAMPLES.find(x => x[0] === id)?.[4] ?? id + '.cif');
export const exampleFile = id => fileText(examplePath(id));
