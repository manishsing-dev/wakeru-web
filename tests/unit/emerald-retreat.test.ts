import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = JSON.parse(readFileSync('src/design-system/tokens/tokens.json','utf8'));
function luminance(hex: string): number {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const components = [1,3,5].map(start => parseInt(hex.slice(start,start+2),16)/255)
    .map(n => n <= 0.04045 ? n / 12.92 : ((n+0.055)/1.055)**2.4);
  return 0.2126*components[0]+0.7152*components[1]+0.0722*components[2];
}
function contrast(a:string,b:string):number {
 const left=luminance(a),right=luminance(b);
 return (Math.max(left,right)+0.05)/(Math.min(left,right)+0.05);
}
for (const [id,mode] of [['retreat','light'],['retreat-dark','dark']] as const) {
 test(`Emerald Retreat ${mode}: all scoped semantic tokens and readable foregrounds`, () => {
   assert.equal(source.themePresets[id].colorScheme,mode);
   const semantic = source.semantic.colors;
   const value=(key:string):string => source.primitives.colors[semantic[key].themes[id].replace('$primitives.colors.','')];
   for (const key of Object.keys(semantic)) assert.equal(typeof value(key),'string',key);
   for (const background of ['surface.canvas','surface.raised','surface.sunken','surface.overlay']) {
     for (const text of ['text.primary','text.secondary','text.tertiary','text.link','text.brand']) {
       assert.ok(contrast(value(background),value(text))>=4.5,`${id}: ${text} on ${background}`);
     }
   }
   for (const control of ['interaction.primary.default','interaction.primary.hover','interaction.primary.active']) {
     assert.ok(contrast(value(control),value('interaction.primary.foreground'))>=4.5,control);
   }
   assert.ok(contrast(value('interaction.secondary'),value('surface.raised'))>=4.5,'muted gold against raised');
 });
}
