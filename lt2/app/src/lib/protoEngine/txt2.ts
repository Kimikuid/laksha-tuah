/**
 * Port TypeScript dari ag-psd 34.2.3 (dist/text.js + dist/engineData.js).
 *
 * Diekstrak verbatim oleh tools/psd-photopea-diagnosis/build-txt2-port.cjs;
 * JANGAN edit logika di sini manual — regenerate bila ag-psd naik versi.
 *
 * Menyediakan encodeEngineData / serializeEngineData / synthesizeTxt2(textObj)
 * -> base64. synthesizeTxt2 dipakai untuk mengisi layer.engineData sebelum
 * writePsd, sehingga writer ag-psd menulis blok Txt2 per layer teks (yang
 * dibutuhkan Photopea/Procraft untuk mengenali teks yang bisa diedit).
 */

  // txt2-port.js — port browser dari ag-psd 34.2.3 (dist/text.js + dist/engineData.js).
  
  // Diekstrak verbatim oleh build-txt2-port.cjs; JANGAN edit manual — regenerate bila ag-psd naik versi.
  
  // Menyediakan AgPsdTxt2.encodeEngineData / .serializeEngineData / .synthesizeTxt2(textObj) -> base64.
  
  // synthesizeTxt2 dipakai untuk mengisi layer.engineData sebelum writePsd,
  
  // sehingga writer ag-psd menulis blok Txt2 per layer teks (yang dibutuhkan Photopea).
  
  function clamp(value: number, min: number, max: number): number { return value < min ? min : (value > max ? max : value); }
  
  const defaultFont = {
      name: 'MyriadPro-Regular',
      script: 0,
      type: 0,
      synthetic: 0,
  };
  const defaultParagraphStyle = {
      justification: 'left',
      firstLineIndent: 0,
      startIndent: 0,
      endIndent: 0,
      spaceBefore: 0,
      spaceAfter: 0,
      autoHyphenate: true,
      hyphenatedWordSize: 6,
      preHyphen: 2,
      postHyphen: 2,
      consecutiveHyphens: 8,
      zone: 36,
      wordSpacing: [0.8, 1, 1.33],
      letterSpacing: [0, 0, 0],
      glyphSpacing: [1, 1, 1],
      autoLeading: 1.2,
      leadingType: 0,
      hanging: false,
      burasagari: false,
      kinsokuOrder: 0,
      everyLineComposer: false,
  };
  const defaultStyle = {
      font: defaultFont,
      fontSize: 12,
      fauxBold: false,
      fauxItalic: false,
      autoLeading: true,
      leading: 0,
      horizontalScale: 1,
      verticalScale: 1,
      tracking: 0,
      autoKerning: true,
      kerning: 0,
      baselineShift: 0,
      fontCaps: 0,
      fontBaseline: 0,
      underline: false,
      strikethrough: false,
      ligatures: true,
      dLigatures: false,
      baselineDirection: 2,
      tsume: 0,
      styleRunAlignment: 2,
      language: 0,
      noBreak: false,
      fillColor: { r: 0, g: 0, b: 0 },
      strokeColor: { r: 0, g: 0, b: 0 },
      fillFlag: true,
      strokeFlag: false,
      fillFirst: true,
      yUnderline: 1,
      outlineWidth: 1,
      characterDirection: 0,
      hindiNumbers: false,
      kashida: 1,
      diacriticPos: 2,
  };
  const defaultGridInfo = {
      isOn: false,
      show: false,
      size: 18,
      leading: 22,
      color: { r: 0, g: 0, b: 255 },
      leadingFillColor: { r: 0, g: 0, b: 255 },
      alignLineHeightToGridFlags: false,
  };
  const paragraphStyleKeys = [
      'justification', 'firstLineIndent', 'startIndent', 'endIndent', 'spaceBefore', 'spaceAfter',
      'autoHyphenate', 'hyphenatedWordSize', 'preHyphen', 'postHyphen', 'consecutiveHyphens',
      'zone', 'wordSpacing', 'letterSpacing', 'glyphSpacing', 'autoLeading', 'leadingType',
      'hanging', 'burasagari', 'kinsokuOrder', 'everyLineComposer',
  ];
  const styleKeys = [
      'font', 'fontSize', 'fauxBold', 'fauxItalic', 'autoLeading', 'leading', 'horizontalScale',
      'verticalScale', 'tracking', 'autoKerning', 'kerning', 'baselineShift', 'fontCaps', 'fontBaseline',
      'underline', 'strikethrough', 'ligatures', 'dLigatures', 'baselineDirection', 'tsume',
      'styleRunAlignment', 'language', 'noBreak', 'fillColor', 'strokeColor', 'fillFlag',
      'strokeFlag', 'fillFirst', 'yUnderline', 'outlineWidth', 'characterDirection', 'hindiNumbers',
      'kashida', 'diacriticPos',
  ];
  const antialias = [
      'none', // 0
      'crisp', // 1
      'strong', // 2
      'smooth', // 3
      'sharp', // 4
      undefined, // 5 - unknown
      'platformLCD', // 6
      'platform', // 7
  ];
  const justification = [
      'left', // 0
      'right', // 1
      'center', // 2
      'justify-left', // 3
      'justify-right', // 4
      'justify-center', // 5
      'justify-all', // 6
  ];
  
  function upperFirst(value: any): any {
      return value.substring(0, 1).toUpperCase() + value.substring(1);
  }
  
  function hsbToRgb(h: any, s: any, v: any): any {
      h = clamp(h || 0, 0, 1);
      s = clamp(s || 0, 0, 1);
      v = clamp(v || 0, 0, 1);
      const h6 = (h * 6) % 6;
      const i = Math.floor(h6);
      const f = h6 - i;
      const p = v * (1 - s);
      const q = v * (1 - s * f);
      const t = v * (1 - s * (1 - f));
      switch (i) {
          case 0: return [v, t, p];
          case 1: return [q, v, p];
          case 2: return [p, v, t];
          case 3: return [p, q, v];
          case 4: return [t, p, v];
          default: return [v, p, q];
      }
  }
  function encodeColor(color: any): any {
      if (!color) {
          return { Type: 1, Values: [0, 0, 0, 0] };
      }
      else if ('r' in color) {
          return { Type: 1, Values: ['a' in color ? color.a / 255 : 1, color.r / 255, color.g / 255, color.b / 255] };
      }
      else if ('fr' in color) {
          return { Type: 1, Values: [1, clamp(color.fr || 0, 0, 1), clamp(color.fg || 0, 0, 1), clamp(color.fb || 0, 0, 1)] };
      }
      else if ('h' in color) {
          const [r, g, b] = hsbToRgb(color.h, color.s, color.b);
          return { Type: 1, Values: [1, r, g, b] };
      }
      else if ('c' in color) {
          return { Type: 2, Values: [1, color.c / 255, color.m / 255, color.y / 255, color.k / 255] };
      }
      else if ('l' in color) {
          throw new Error('LAB colors are not supported in text layers, use RGB, CMYK or grayscale color instead');
      }
      else if ('k' in color) {
          return { Type: 0, Values: [1, color.k / 255] };
      }
      else {
          throw new Error('Invalid color type in text layer');
      }
  }
  
  function findOrAddFont(fonts: any, font: any): any {
      // Photoshop writes separate entries for the same font with different synthetic (faux bold/italic) styles
      for (let i = 0; i < fonts.length; i++) {
          if (fonts[i].name === font.name && (fonts[i].synthetic || 0) === (font.synthetic || 0))
              return i;
      }
      fonts.push(font);
      return fonts.length - 1;
  }
  
  function encodeObject(obj: any, keys: any, fonts: any): any {
      var _a;
      const result: Record<string, any> = {};
      for (const key of keys) {
          const Key = upperFirst(key);
          if (obj[key] === undefined)
              continue;
          if (key === 'justification') {
              result[Key] = Math.max(0, justification.indexOf((_a = obj[key]) !== null && _a !== void 0 ? _a : 'left')); // default to 'left' for unknown values
          }
          else if (key === 'font') {
              result[Key] = findOrAddFont(fonts, obj[key]);
          }
          else if (key === 'fillColor' || key === 'strokeColor') {
              result[Key] = encodeColor(obj[key]);
          }
          else {
              result[Key] = obj[key];
          }
      }
      return result;
  }
  function encodeParagraphStyle(obj: any, fonts: any): any {
      return encodeObject(obj, paragraphStyleKeys, fonts);
  }
  function encodeStyle(obj: any, fonts: any): any {
      return encodeObject(obj, styleKeys, fonts);
  }
  
  function adjustRunLengths(runs: any, removed: any): any {
      if (!runs || !removed.length)
          return runs;
      let start = 0;
      let removedIndex = 0;
      return runs.map((run: any) => {
          const length = Math.max(0, run.length || 0);
          const end = start + length;
          let count = 0;
          while (removedIndex < removed.length && removed[removedIndex] < end) {
              if (removed[removedIndex] >= start)
                  count++;
              removedIndex++;
          }
          start = end;
          return Object.assign(Object.assign({}, run), { length: length - count });
      });
  }
  function encodeEngineData(data: any): any {
      var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o;
      const sourceText = data.text || '';
      const removedIndices = []; // indices of \r characters removed from \r\n pairs
      for (let i = 0; i < sourceText.length - 1; i++) {
          if (sourceText.charCodeAt(i) === 13 && sourceText.charCodeAt(i + 1) === 10)
              removedIndices.push(i);
      }
      const text = `${sourceText.replace(/\r?\n/g, '\r')}\r`;
      const fonts = [
          { name: 'AdobeInvisFont', script: 0, type: 0, synthetic: 0 },
      ];
      const defFont = ((_a = data.style) === null || _a === void 0 ? void 0 : _a.font) || ((_c = (_b = data.styleRuns) === null || _b === void 0 ? void 0 : _b.find((s: any) => s.style.font)) === null || _c === void 0 ? void 0 : _c.style.font) || defaultFont;
      const paragraphRunArray = [];
      const paragraphRunLengthArray = [];
      const paragraphRuns = adjustRunLengths(data.paragraphStyleRuns, removedIndices);
      if (paragraphRuns && paragraphRuns.length) {
          let leftLength = text.length;
          for (const run of paragraphRuns) {
              let runLength = Math.min(run.length, leftLength);
              leftLength -= runLength;
              // extend last run if it's only for trailing \r (last run has 0 length if it's for empty last paragraph)
              if (leftLength === 1 && run === paragraphRuns[paragraphRuns.length - 1]) {
                  runLength++;
                  leftLength--;
              }
              if (!runLength)
                  continue; // ignore 0 size runs
              paragraphRunLengthArray.push(runLength);
              paragraphRunArray.push({
                  ParagraphSheet: {
                      DefaultStyleSheet: 0,
                      Properties: encodeParagraphStyle(Object.assign(Object.assign(Object.assign({}, defaultParagraphStyle), data.paragraphStyle), run.style), fonts),
                  },
                  Adjustments: { Axis: [1, 0, 1], XY: [0, 0] },
              });
          }
          if (leftLength) {
              paragraphRunLengthArray.push(leftLength);
              paragraphRunArray.push({
                  ParagraphSheet: {
                      DefaultStyleSheet: 0,
                      Properties: encodeParagraphStyle(Object.assign(Object.assign({}, defaultParagraphStyle), data.paragraphStyle), fonts),
                  },
                  Adjustments: { Axis: [1, 0, 1], XY: [0, 0] },
              });
          }
      }
      else {
          for (let i = 0, last = 0; i < text.length; i++) {
              if (text.charCodeAt(i) === 13) { // \r
                  paragraphRunLengthArray.push(i - last + 1);
                  paragraphRunArray.push({
                      ParagraphSheet: {
                          DefaultStyleSheet: 0,
                          Properties: encodeParagraphStyle(Object.assign(Object.assign({}, defaultParagraphStyle), data.paragraphStyle), fonts),
                      },
                      Adjustments: { Axis: [1, 0, 1], XY: [0, 0] },
                  });
                  last = i + 1;
              }
          }
      }
      const styleSheetData = encodeStyle(Object.assign(Object.assign({}, defaultStyle), { font: defFont }), fonts);
      const styleRuns = ((_d = data.styleRuns) === null || _d === void 0 ? void 0 : _d.length) ?
          adjustRunLengths(data.styleRuns, removedIndices) :
          [{ length: text.length, style: data.style || {} }];
      const styleRunArray = [];
      const styleRunLengthArray = [];
      let leftLength = text.length;
      for (const run of styleRuns) {
          let runLength = Math.min(run.length, leftLength);
          leftLength -= runLength;
          if (!runLength)
              continue; // ignore 0 size runs
          // extend last run if it's only for trailing \r
          if (leftLength === 1 && run === styleRuns[styleRuns.length - 1]) {
              runLength++;
              leftLength--;
          }
          styleRunLengthArray.push(runLength);
          styleRunArray.push({
              StyleSheet: {
                  StyleSheetData: encodeStyle(Object.assign(Object.assign({ kerning: 0, autoKerning: true, fillColor: { r: 0, g: 0, b: 0 } }, data.style), run.style), fonts),
              },
          });
      }
      // add extra run to the end if existing ones didn't fill it up
      if (leftLength) {
          styleRunLengthArray.push(leftLength);
          styleRunArray.push({
              StyleSheet: {
                  StyleSheetData: encodeStyle(Object.assign({ kerning: 0, autoKerning: true, fillColor: { r: 0, g: 0, b: 0 } }, data.style), fonts),
              },
          });
      }
      const gridInfo = Object.assign(Object.assign({}, defaultGridInfo), data.gridInfo);
      const antiAliasIndex = antialias.indexOf((_e = data.antiAlias) !== null && _e !== void 0 ? _e : 'sharp');
      const WritingDirection = data.orientation === 'vertical' ? 2 : 0;
      const Procession = data.orientation === 'vertical' ? 1 : 0;
      const ShapeType = data.shapeType === 'box' ? 1 : 0;
      const Photoshop: Record<string, any> = {
          ShapeType,
      };
      if (ShapeType === 0) {
          Photoshop.PointBase = data.pointBase || [0, 0];
      }
      else {
          Photoshop.BoxBounds = data.boxBounds || [0, 0, 0, 0];
      }
      // needed for correct order of properties
      Photoshop.Base = {
          ShapeType,
          TransformPoint0: [1, 0],
          TransformPoint1: [0, 1],
          TransformPoint2: [0, 0],
      };
      const defaultResources = {
          KinsokuSet: [
              {
                  Name: 'PhotoshopKinsokuHard',
                  NoStart: '、。，．・：；？！ー―’”）〕］｝〉》」』】ヽヾゝゞ々ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ゛゜?!)]},.:;℃℉¢％‰',
                  NoEnd: '‘“（〔［｛〈《「『【([{￥＄£＠§〒＃',
                  Keep: '―‥',
                  Hanging: '、。.,',
              },
              {
                  Name: 'PhotoshopKinsokuSoft',
                  NoStart: '、。，．・：；？！’”）〕］｝〉》」』】ヽヾゝゞ々',
                  NoEnd: '‘“（〔［｛〈《「『【',
                  Keep: '―‥',
                  Hanging: '、。.,',
              },
          ],
          MojiKumiSet: [
              { InternalName: 'Photoshop6MojiKumiSet1' },
              { InternalName: 'Photoshop6MojiKumiSet2' },
              { InternalName: 'Photoshop6MojiKumiSet3' },
              { InternalName: 'Photoshop6MojiKumiSet4' },
          ],
          TheNormalStyleSheet: 0,
          TheNormalParagraphSheet: 0,
          ParagraphSheetSet: [
              {
                  Name: 'Normal RGB',
                  DefaultStyleSheet: 0,
                  Properties: encodeParagraphStyle(Object.assign(Object.assign({}, defaultParagraphStyle), data.paragraphStyle), fonts),
              },
          ],
          StyleSheetSet: [
              {
                  Name: 'Normal RGB',
                  StyleSheetData: styleSheetData,
              },
          ],
          FontSet: fonts.map(f => ({
              Name: f.name,
              Script: f.script || 0,
              FontType: f.type || 0,
              Synthetic: f.synthetic || 0,
          })),
          SuperscriptSize: (_f = data.superscriptSize) !== null && _f !== void 0 ? _f : 0.583,
          SuperscriptPosition: (_g = data.superscriptPosition) !== null && _g !== void 0 ? _g : 0.333,
          SubscriptSize: (_h = data.subscriptSize) !== null && _h !== void 0 ? _h : 0.583,
          SubscriptPosition: (_j = data.subscriptPosition) !== null && _j !== void 0 ? _j : 0.333,
          SmallCapSize: (_k = data.smallCapSize) !== null && _k !== void 0 ? _k : 0.7,
      };
      const engineData = {
          EngineDict: {
              Editor: { Text: text },
              ParagraphRun: {
                  DefaultRunData: {
                      ParagraphSheet: { DefaultStyleSheet: 0, Properties: {} },
                      Adjustments: { Axis: [1, 0, 1], XY: [0, 0] },
                  },
                  RunArray: paragraphRunArray,
                  RunLengthArray: paragraphRunLengthArray,
                  IsJoinable: 1,
              },
              StyleRun: {
                  DefaultRunData: { StyleSheet: { StyleSheetData: {} } },
                  RunArray: styleRunArray,
                  RunLengthArray: styleRunLengthArray,
                  IsJoinable: 2,
              },
              GridInfo: {
                  GridIsOn: !!gridInfo.isOn,
                  ShowGrid: !!gridInfo.show,
                  GridSize: (_l = gridInfo.size) !== null && _l !== void 0 ? _l : 18,
                  GridLeading: (_m = gridInfo.leading) !== null && _m !== void 0 ? _m : 22,
                  GridColor: encodeColor(gridInfo.color),
                  GridLeadingFillColor: encodeColor(gridInfo.leadingFillColor),
                  AlignLineHeightToGridFlags: !!gridInfo.alignLineHeightToGridFlags,
              },
              AntiAlias: antiAliasIndex === -1 ? antialias.indexOf('sharp') : antiAliasIndex,
              UseFractionalGlyphWidths: (_o = data.useFractionalGlyphWidths) !== null && _o !== void 0 ? _o : true,
              Rendered: {
                  Version: 1,
                  Shapes: {
                      WritingDirection,
                      Children: [
                          {
                              ShapeType,
                              Procession,
                              Lines: { WritingDirection, Children: [] },
                              Cookie: { Photoshop },
                          },
                      ],
                  },
              },
          },
          ResourceDict: Object.assign({}, defaultResources),
          DocumentResources: Object.assign({}, defaultResources),
      };
      return engineData;
  }
  
  const floatKeys = [
      'Axis', 'XY', 'Zone', 'WordSpacing', 'FirstLineIndent', 'GlyphSpacing', 'StartIndent', 'EndIndent', 'SpaceBefore',
      'SpaceAfter', 'LetterSpacing', 'Values', 'GridSize', 'GridLeading', 'PointBase', 'BoxBounds', 'TransformPoint0', 'TransformPoint1',
      'TransformPoint2', 'FontSize', 'Leading', 'HorizontalScale', 'VerticalScale', 'BaselineShift', 'Tsume',
      'OutlineWidth', 'AutoLeading',
  ];
  const intArrays = ['RunLengthArray'];
  function serializeEngineData(data: any, condensed: any = false): any {
      let buffer = new Uint8Array(1024);
      let offset = 0;
      let indent = 0;
      function write(value: any): any {
          if (offset >= buffer.length) {
              const newBuffer = new Uint8Array(buffer.length * 2);
              newBuffer.set(buffer);
              buffer = newBuffer;
          }
          buffer[offset] = value;
          offset++;
      }
      function writeString(value: any): any {
          for (let i = 0; i < value.length; i++) {
              write(value.charCodeAt(i));
          }
      }
      function writeIndent(): any {
          if (condensed) {
              writeString(' ');
          }
          else {
              for (let i = 0; i < indent; i++) {
                  writeString('\t');
              }
          }
      }
      function writeProperty(key: any, value: any): any {
          writeIndent();
          writeString(`/${key}`);
          writeValue(value, key, true);
          if (!condensed)
              writeString('\n');
      }
      // NaN and Infinity can't be represented in engine data, write them as 0
      function finite(value: any): any {
          return Number.isFinite(value) ? value : 0;
      }
      function serializeInt(value: any): any {
          return finite(value).toString();
      }
      function serializeFloat(value: any): any {
          return finite(value).toFixed(5)
              .replace(/(\d)0+$/g, '$1')
              .replace(/^0+\.([1-9])/g, '.$1')
              .replace(/^-0+\.0(\d)/g, '-.0$1');
      }
      function serializeNumber(value: any, key?: any): any {
          value = finite(value);
          const isFloat = (key && floatKeys.indexOf(key) !== -1) || (value | 0) !== value;
          return isFloat ? serializeFloat(value) : serializeInt(value);
      }
      function getKeys(value: any): any {
          const keys = Object.keys(value);
          if (keys.indexOf('98') !== -1)
              keys.unshift(...keys.splice(keys.indexOf('98'), 1));
          if (keys.indexOf('99') !== -1)
              keys.unshift(...keys.splice(keys.indexOf('99'), 1));
          return keys;
      }
      function writeStringByte(value: any): any {
          if (value === 40 || value === 41 || value === 92) { // ( ) \
              write(92); // \
          }
          write(value);
      }
      function writeValue(value: any, key?: any, inProperty: any = false): any {
          function writePrefix(): any {
              if (inProperty) {
                  writeString(' ');
              }
              else {
                  writeIndent();
              }
          }
          if (value === null || value === undefined) { // undefined is only written for array items, properties are skipped
              writePrefix();
              writeString(condensed ? '/nil' : 'null');
          }
          else if (typeof value === 'number') {
              writePrefix();
              writeString(serializeNumber(value, key));
          }
          else if (typeof value === 'boolean') {
              writePrefix();
              writeString(value ? 'true' : 'false');
          }
          else if (typeof value === 'string') {
              writePrefix();
              if ((key === '99' || key === '98') && value.charAt(0) === '/') {
                  writeString(value);
              }
              else {
                  writeString('(');
                  write(0xfe);
                  write(0xff);
                  for (let i = 0; i < value.length; i++) {
                      const code = value.charCodeAt(i);
                      writeStringByte((code >> 8) & 0xff);
                      writeStringByte(code & 0xff);
                  }
                  writeString(')');
              }
          }
          else if (Array.isArray(value)) {
              writePrefix();
              if (value.every(x => typeof x === 'number')) {
                  writeString('[');
                  const intArray = intArrays.indexOf(key) !== -1;
                  for (const x of value) {
                      writeString(' ');
                      writeString(intArray ? serializeNumber(x) : serializeFloat(x));
                  }
                  writeString(' ]');
              }
              else {
                  writeString('[');
                  if (!condensed)
                      writeString('\n');
                  for (const x of value) {
                      writeValue(x, key);
                      if (!condensed)
                          writeString('\n');
                  }
                  writeIndent();
                  writeString(']');
              }
          }
          else if (typeof value === 'object') {
              if (inProperty && !condensed)
                  writeString('\n');
              writeIndent();
              writeString('<<');
              if (!condensed)
                  writeString('\n');
              indent++;
              for (const key of getKeys(value)) {
                  if (value[key] !== undefined)
                      writeProperty(key, value[key]);
              }
              indent--;
              writeIndent();
              writeString('>>');
          }
          return undefined;
      }
      if (condensed) {
          if (typeof data === 'object') {
              for (const key of getKeys(data)) {
                  if (data[key] !== undefined)
                      writeProperty(key, data[key]);
              }
          }
      }
      else {
          writeString('\n\n');
          writeValue(data);
      }
      return buffer.slice(0, offset);
  }

  // Ubah Uint8Array EngineData menjadi base64 (chunked agar tidak stack overflow
  // pada teks panjang; JANGAN pakai String.fromCharCode(...bytes) langsung).
  function bytesToBase64(bytes: Uint8Array): string {
    // Node (Buffer) atau browser (btoa) — chunked agar tidak stack overflow.
    const g = globalThis as unknown as { Buffer?: { from: (b: Uint8Array) => { toString: (e: string) => string } }; btoa?: (s: string) => string };
    if (g.Buffer) return g.Buffer.from(bytes).toString('base64');
    let s = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CH)));
    }
    return (g.btoa as (s: string) => string)(s);
  }
  // Satu-satunya API yang dipakai writer prototipe: isi layer.engineData dengan
  // base64 EngineData dari objek teks yang sama, lalu writePsd TANPA
  // invalidateTextLayers akan menulis blok 'Txt2' untuk layer itu.
  function synthesizeTxt2(textObj: any): any {
    return bytesToBase64(serializeEngineData(encodeEngineData(textObj)));
  }

export { encodeEngineData, serializeEngineData, synthesizeTxt2 };
