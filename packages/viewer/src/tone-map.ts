// Tone mapping: the Khronos PBR Neutral curve, with its toe applied to luminance.
//
// Neutral leaves colours below 0.76 untouched and rolls highlights off towards white, so
// stone keeps its true colour in daylight. Its toe, though, subtracts the smallest channel
// (up to 0.04) from all three. In a moonlit scene, where most values are under 0.1, that more
// than doubles saturation and turns grey stone amber. Here the same toe is applied to
// luminance and the colour scaled to match, which keeps the contrast and not the colour shift.
// It is also used at half strength: at full strength it crushes a moonlit scene to black.
// Reference: https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral
import { Fn, dot, float, max, mix, select, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

const START_COMPRESSION = 0.8 - 0.04;
const DESATURATION = 0.15;
const TOE_STRENGTH = 0.5;

export function neutralToneMap(input: Node<'vec4'>): Node<'vec4'> {
  return Fn(() => {
    const raw = vec3(input.rgb);
    const y = max(dot(raw, vec3(0.2126, 0.7152, 0.0722)), float(1e-6));
    const offset = select(y.lessThan(0.08), y.sub(y.mul(y).mul(6.25)), float(0.04)).mul(TOE_STRENGTH);
    const color = raw.mul(y.sub(offset).div(y)).toVar();
    const peak = max(color.r, max(color.g, color.b));
    const d = float(1 - START_COMPRESSION);
    const newPeak = float(1).sub(d.mul(d).div(peak.add(d).sub(START_COMPRESSION)));
    const scaled = color.mul(newPeak.div(max(peak, float(1e-6))));
    const g = float(1).sub(float(1).div(float(DESATURATION).mul(peak.sub(newPeak)).add(1)));
    const compressed = mix(scaled, vec3(newPeak), g);
    return vec4(select(peak.lessThan(START_COMPRESSION), color, compressed), 1);
  })();
}
