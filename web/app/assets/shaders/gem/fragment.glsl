varying vec3 vPos;
varying vec3 vEye;

uniform mat4 modelMatrix;

const int BOUNCES = 5;
const float INRADIUS = 0.794654;
const float A = 0.356822;
const float B = 0.934172;
const float C = 0.577350;
const vec3 AXES[10] = vec3[10](
  vec3(C, C, C), vec3(-C, C, C), vec3(C, -C, C), vec3(C, C, -C),
  vec3(A, 0.0, B), vec3(-A, 0.0, B),
  vec3(B, A, 0.0), vec3(B, -A, 0.0),
  vec3(0.0, B, A), vec3(0.0, B, -A)
);

float strip(vec3 dir, vec3 axis, float at) {
  return 1.0 - smoothstep(0.0, 0.2, abs(dot(dir, normalize(axis)) - at));
}

vec3 studio(vec3 localDir) {
  vec3 dir = normalize(mat3(modelMatrix) * localDir);

  vec3 color = mix(
    vec3(0.01, 0.02, 0.05),
    vec3(0.16, 0.32, 0.40),
    smoothstep(-0.6, 0.9, dir.y)
  );

  color += vec3(1.2, 1.3, 1.35) * strip(dir, vec3(0.5, 1.0, 0.4), 0.72);
  color += vec3(0.42, 0.66, 0.76) * strip(dir, vec3(-1.0, 0.3, 0.5), 0.55);
  color += vec3(0.34, 0.48, 0.60) * strip(dir, vec3(0.3, -0.8, -0.6), 0.6);

  return color;
}

float fresnel(float cosine) {
  return 0.05 + 0.95 * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
}

float exitFacet(vec3 p, vec3 d, out vec3 normal) {
  float nearest = 1e5;

  for (int i = 0; i < 10; i++) {
    float along = dot(d, AXES[i]);
    float side = along < 0.0 ? -1.0 : 1.0;
    float t = (INRADIUS - side * dot(p, AXES[i])) / max(abs(along), 1e-5);

    if (t < nearest) {
      nearest = t;
      normal = side * AXES[i];
    }
  }

  return nearest;
}

vec3 inside(vec3 p, vec3 view, vec3 facet, float ior) {
  vec3 d = refract(view, facet, 1.0 / ior);
  vec3 color = vec3(0.0);
  float left = 1.0;

  for (int i = 0; i < BOUNCES; i++) {
    vec3 n;
    p += d * exitFacet(p, d, n);

    vec3 leaving = refract(d, -n, ior);

    if (dot(leaving, leaving) > 0.0) {
      float kept = fresnel(dot(leaving, n));

      color += left * (1.0 - kept) * studio(leaving);
      left *= kept;
    }

    d = reflect(d, -n);
    left *= 0.92;

    if (left < 0.003) break;
  }

  return color + left * studio(d);
}

void main() {
  vec3 view = normalize(vPos - vEye);

  float first = -1.0;
  float second = -1.0;
  vec3 facet = vec3(0.0);

  for (int i = 0; i < 10; i++) {
    float along = dot(vPos, AXES[i]);

    if (abs(along) > first) {
      second = first;
      first = abs(along);
      facet = sign(along) * AXES[i];
    } else {
      second = max(second, abs(along));
    }
  }

  vec3 color = vec3(
    inside(vPos, view, facet, 1.532).r,
    inside(vPos, view, facet, 1.55).g,
    inside(vPos, view, facet, 1.570).b
  );

  color = mix(color, vec3(dot(color, vec3(0.3, 0.55, 0.15))), 0.5);
  color *= vec3(0.88, 1.0, 1.08);

  color = mix(color, studio(reflect(view, facet)), fresnel(-dot(view, facet)));

  float edge = 1.0 - smoothstep(0.0, 0.009, first - second);
  color += vec3(0.55, 0.70, 0.80) * 0.4 * edge;

  gl_FragColor = vec4(color, 1.0);
  gl_FragColor = sRGBTransferEOTF(gl_FragColor);
  #include <colorspace_fragment>
}
