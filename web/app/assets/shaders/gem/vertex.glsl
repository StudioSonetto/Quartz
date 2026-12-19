varying vec3 vPos;
varying vec3 vEye;

void main() {
  vPos = position;
  vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
