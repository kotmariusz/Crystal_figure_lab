# SPDX-License-Identifier: GPL-3.0-or-later
"""Makes the twelve fonts of the figures from Liberation, DejaVu and Latin Modern.

Only needed to add letters or signs: put them into SIGNS and run  python3 make_fonts.py  in this folder.
Needs fontTools (pip install fonttools) and, on Debian or Ubuntu, the packages
fonts-liberation, fonts-dejavu-core, fonts-dejavu-extra and fonts-lmodern.
The licences of Liberation and Latin Modern want changed fonts to have another name, so the results are called
Figure Sans, Figure Serif and Figure Roman. LICENSES.txt lists the changes.
"""
import os
from fontTools import subset
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
TRUETYPE, OPENTYPE = '/usr/share/fonts/truetype/', '/usr/share/texmf/fonts/opentype/public/'

# Latin letters with accents, Greek, and the signs that figures of crystals need
SIGNS = {*range(0x20, 0x7f), *range(0xa0, 0x180), *range(0x391, 0x3ca), 0x3d1, 0x3d5, 0x3f5, *range(0x2010, 0x2016), *range(0x2190, 0x2196)}
SIGNS |= {ord(c) for c in '‘’‚“”„†•…‰′″⁄€ℓℏ∂∆∇∈∏∑−∕√∝∞∠∥∫≈≠≡≤≥⊕⊗⊙⊥⟂⟨⟩○●■□'}


def liberation_and_dejavu():
    families = {
        'sans': (TRUETYPE + 'liberation/LiberationSans-%s.ttf', ('Regular', 'Bold', 'Italic'), 'Figure Sans'),
        'serif': (TRUETYPE + 'liberation/LiberationSerif-%s.ttf', ('Regular', 'Bold', 'Italic'), 'Figure Serif'),
        'dejavu': (TRUETYPE + 'dejavu/DejaVuSans%s.ttf', ('', '-Bold', '-Oblique'), 'DejaVu Sans'),
    }
    for key, (path, files, name) in families.items():
        for file, tag, style in zip(files, 'rbi', ('Regular', 'Bold', 'Italic')):
            font = TTFont(path % file)
            o = subset.Options()
            o.hinting, o.layout_features, o.notdef_outline, o.glyph_names = False, [], True, False
            o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
            o.drop_tables += ['GPOS', 'GSUB', 'GDEF', 'kern', 'DSIG', 'MATH', 'FFTM', 'gasp', 'cvt ', 'fpgm', 'prep']
            s = subset.Subsetter(o)
            s.populate(unicodes=SIGNS)
            s.subset(font)
            ps = name.replace(' ', '') + '-' + style
            new = {1: name, 2: style, 3: ps + ', a subset', 4: f'{name} {style}', 6: ps}
            for r in list(font['name'].names):
                if r.nameID in new:
                    font['name'].setName(new[r.nameID], r.nameID, r.platformID, r.platEncID, r.langID)
            save(font, key, tag)


def latin_modern():
    """Latin Modern Roman 10, with Greek letters and signs from Latin Modern Math, as TrueType"""
    math = TTFont(OPENTYPE + 'lm-math/latinmodern-math.otf')
    math_cmap, math_glyphs = math.getBestCmap(), math.getGlyphSet()
    # small Greek letters are italic in formulas, capital ones upright. In italic text both are italic.
    small, big = {'r': 0x1d6fc, 'b': 0x1d736, 'i': 0x1d6fc}, {'r': None, 'b': 0x1d6a8, 'i': 0x1d6e2}
    other = {'r': {0x3f5: 0x1d716, 0x3d1: 0x1d717, 0x3d5: 0x1d719}, 'b': {0x3f5: 0x1d750, 0x3d1: 0x1d751, 0x3d5: 0x1d753}}
    other['i'] = other['r']

    def in_math(u, tag):
        if 0x3b1 <= u <= 0x3c9:
            return small[tag] + u - 0x3b1
        if 0x391 <= u <= 0x3a9 and big[tag]:
            return big[tag] + u - 0x391
        return other[tag].get(u, u)

    notice = ('This is a changed version of Latin Modern Roman 2.004 and Latin Modern Math 1.959 by B. Jackowski, J. M. Nowacki, P. Strzelczyk '
              'and P. Pianowski (GUST e-foundry). It is released under the GUST Font License. The changes are listed in LICENSES.txt beside this file.')
    for file, tag, style in (('regular', 'r', 'Regular'), ('bold', 'b', 'Bold'), ('italic', 'i', 'Italic')):
        old = TTFont(OPENTYPE + f'lm/lmroman10-{file}.otf')
        cmap, glyph_set = old.getBestCmap(), old.getGlyphSet()
        order, chars, glyphs, widths = ['.notdef'], {}, {}, {}

        def take(name, source, glyph):
            rec = DecomposingRecordingPen(source)
            source[glyph].draw(rec)
            pen = TTGlyphPen(None)
            rec.replay(Cu2QuPen(pen, .6, reverse_direction=True))
            glyphs[name], widths[name] = pen.glyph(), round(source[glyph].width)

        take('.notdef', glyph_set, '.notdef')
        for u in sorted(SIGNS):
            if u in cmap and not 0x391 <= u <= 0x3f5:
                source, glyph = glyph_set, cmap[u]
            else:
                source, glyph = math_glyphs, math_cmap.get(in_math(u, tag)) or math_cmap.get(u)
            if glyph:
                name = 'u%04X' % u
                take(name, source, glyph)
                order.append(name)
                chars[u] = name
        b = FontBuilder(1000, isTTF=True)
        b.setupGlyphOrder(order)
        b.setupCharacterMap(chars)
        b.setupGlyf(glyphs)
        glyf = b.font['glyf']
        b.setupHorizontalMetrics({n: (widths[n], glyf[n].xMin if glyf[n].numberOfContours else 0) for n in order})
        b.setupHorizontalHeader(ascent=old['hhea'].ascent, descent=old['hhea'].descent)
        ps, os2 = 'FigureRoman-' + style, old['OS/2']
        b.setupNameTable(dict(copyright=notice, familyName='Figure Roman', styleName=style, uniqueFontIdentifier=ps + ', a subset', fullName='Figure Roman ' + style,
                              version='Version 1.001; from Latin Modern 2.004 and Latin Modern Math 1.959', psName=ps, licenseDescription=notice,
                              licenseInfoURL='http://tug.org/fonts/licenses/GUST-FONT-LICENSE.txt'))
        b.setupOS2(sTypoAscender=os2.sTypoAscender, sTypoDescender=os2.sTypoDescender, usWinAscent=os2.usWinAscent, usWinDescent=os2.usWinDescent,
                   sCapHeight=os2.sCapHeight, sxHeight=os2.sxHeight, usWeightClass=700 if tag == 'b' else 400, fsSelection={'r': 64, 'b': 32, 'i': 1}[tag])
        b.font['head'].macStyle = {'r': 0, 'b': 1, 'i': 2}[tag]
        b.setupPost(italicAngle=old['post'].italicAngle, keepGlyphNames=False)
        save(b.font, 'roman', tag)


def save(font, key, tag):
    path = os.path.join(HERE, f'{key}-{tag}.ttf')
    font.save(path)
    print(os.path.basename(path), os.path.getsize(path), 'bytes,', len(font.getGlyphOrder()), 'glyphs')


if __name__ == '__main__':
    liberation_and_dejavu()
    latin_modern()
