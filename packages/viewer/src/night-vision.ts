// "Eye" mode: how human vision changes in the dark (the Purkinje shift).
//
// Below ~5 cd/m² cones give way to rods: colour drains away and the image shifts towards
// blue-grey, because rods are most sensitive to blue-green light. Below ~0.005 cd/m² vision is
// purely rod-based. The input is pre-exposed scene colour; dividing by the exposure recovers
// absolute luminance, which is what decides how dark-adapted the eye is.
import { Fn, dot, float, log2, max, mix, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { PHOTOPIC_LUMINANCE, SCOTOPIC_LUMINANCE } from '@temples/sky';

export class NightVision {
  /** 1 in eye mode, 0 in camera mode. */
  readonly strength = uniform(1);
  /** 1 / exposure, to turn pre-exposed values back into cd/m². */
  readonly inverseExposure = uniform(1);

  apply(input: Node<'vec4'>): Node<'vec4'> {
    return Fn(() => {
      const c = vec3(input.rgb).toVar();
      const absoluteY = dot(c, vec3(0.2126, 0.7152, 0.0722)).mul(this.inverseExposure);
      const log10Y = log2(max(absoluteY, float(1e-7))).mul(0.30103);
      const photopic = smoothstep(Math.log10(SCOTOPIC_LUMINANCE), Math.log10(PHOTOPIC_LUMINANCE), log10Y);
      // Scotopic luminance from linear sRGB (via CIE XYZ: V' ≈ −0.702 X + 1.039 Y + 0.433 Z),
      // normalised so white keeps its brightness, then tinted the blue-grey of night vision.
      const scotopicY = max(float(0), dot(c, vec3(-0.0602, 0.5437, 0.3599)).div(0.8434));
      const rods = vec3(0.846, 1.016, 1.302).mul(scotopicY);
      const weight = mix(float(1), photopic, this.strength);
      return vec4(mix(rods, c, weight), 1);
    })();
  }
}
