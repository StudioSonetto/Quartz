uniform float grain; // 0.1

varying vec2 vUv;
varying vec3 vColor;

float random(vec2 st) {
  return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
}

void main() {
  vec2 uvNoise = vUv * 500.0;
  float noise = random(uvNoise) * grain;

  vec3 color = vColor + noise;

  gl_FragColor = vec4(color, 1.0);
  gl_FragColor = sRGBTransferEOTF(gl_FragColor);
  #include <colorspace_fragment>
}
