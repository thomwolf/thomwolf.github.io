// Magic-Sand shaders, ported from bin/data/shaders/shadersGL3/{elevationShader,heightMapShader}.{vert,frag}
// (GLSL 1.50 -> GLSL ES 3.00 for WebGL2 / three.js RawShaderMaterial).
//
// Original headers:
//   heightMapShader / elevationShader. Copyright (c) 2016 Thomas Wolf
//   -- adapted from SurfaceRenderer / SurfaceAddContourLines by Oliver Kreylos, Copyright (c) 2012-2015 Oliver Kreylos
//   This file is part of the Magic Sand. The Magic Sand is free software; you can redistribute it and/or modify it under the
//   terms of the GNU General Public License as published by the Free Software Foundation; either version 2 of the License, or
//   (at your option) any later version. It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
//   even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See LICENSE in this folder.
//
// What changed, and only that:
//  - `sampler2DRect tex0` (the filtered Kinect depth image) -> `sampler2D tex0` read with texelFetch at the vertex's depth-image
//    texel (attribute `texel`), the same value the rect lookup at the pixel centre returned.
//  - kinectWorldMatrix (depth-image -> Kinect world space) is replaced by an ideal Kinect looking straight down: world = (x, y,
//    depth) with x, y in depth-image pixels. kinectProjMatrix keeps its role (world -> projector pixels, then / z): here the ideal
//    calibration of a projector aligned with the Kinect, so the picture lands on the sand where the sand is.
//  - modelViewProjectionMatrix -> three's projectionMatrix * modelViewMatrix (an orthographic camera in projector pixels, as
//    openFrameworks sets up for an FBO).
//  - heightColorMapSampler was a 512 x 1 sampler2DRect read at texel coordinate `depthfrag`: here a sampler2D read at
//    depthfrag / 512. pixelCornerElevationSampler (the contour-line FBO, also a rect texture read at gl_FragCoord) -> texelFetch
//    at ivec2(gl_FragCoord.xy), identical for a pixel-centred lookup.
//  - colours: the colour map texture is sRGB and the render target is sRGB, so the bytes written are the colour map's bytes.

export const ELEVATION_VERT = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 modelViewMatrix, projectionMatrix;
in vec3 position;          // depth-image (Kinect) pixel coordinates
in vec2 texel;             // the depth-image texel of this vertex
out float depthfrag;
uniform sampler2D tex0;                      // Sampler for the depth image-space elevation texture
uniform vec2 depthTransformation;            // Normalisation factor and offset applied by openframeworks
uniform vec2 contourLineFboTransformation;   // Transformation from elevation to normalized contourline fbo unit factor and offset
uniform mat4 kinectProjMatrix;               // Transformation from kinect world space to proj image space
uniform vec4 basePlaneEq;                    // Base plane equation
void main() {
  vec4 pos = vec4(position, 1.0);
  /* Set the vertex' depth image-space z coordinate from the texture: */
  float depth1 = texelFetch(tex0, ivec2(texel), 0).r;
  float depth = depth1 * depthTransformation.x + depthTransformation.y;
  pos.z = depth; pos.w = 1.0;
  /* Transform the vertex from depth image space to world space (ideal Kinect looking straight down): */
  vec4 vertexCcx = vec4(pos.xy, depth, 1.0);
  /* Take into account baseplane orientation and location: */
  float elevation = dot(basePlaneEq, vertexCcx);
  depthfrag = (elevation - contourLineFboTransformation.y) / contourLineFboTransformation.x;
  /* Transform vertex to proj coordinates: */
  vec4 screenPos = kinectProjMatrix * vertexCcx;
  vec4 projectedPoint = screenPos / screenPos.z;
  projectedPoint.z = 0.0; projectedPoint.w = 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * projectedPoint;
}`;

export const ELEVATION_FRAG = /* glsl */`
precision highp float;
in float depthfrag;
out vec4 outputColor;
void main() {
  outputColor = vec4(depthfrag, 0.0, 0.0, 1.0); // Write the elevation directly into the frame buffer
}`;

export const HEIGHTMAP_VERT = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
uniform mat4 modelViewMatrix, projectionMatrix;
in vec3 position;
in vec2 texel;
out float depthfrag;
uniform sampler2D tex0;                      // Sampler for the depth image-space elevation texture
uniform mat4 kinectProjMatrix;               // Transformation from kinect world space to proj image space
uniform vec2 heightColorMapTransformation;   // Transformation from elevation to height color map texture coordinate factor and offset
uniform vec2 depthTransformation;            // Normalisation factor and offset applied by openframeworks
uniform vec4 basePlaneEq;                    // Base plane equation
void main() {
  vec4 pos = vec4(position, 1.0);
  /* Set the vertex' depth image-space z coordinate from the texture: */
  float depth1 = texelFetch(tex0, ivec2(texel), 0).r;
  float depth = depth1 * depthTransformation.x + depthTransformation.y;
  pos.z = depth; pos.w = 1.0;
  /* Transform the vertex from depth image space to world space (ideal Kinect looking straight down): */
  vec4 vertexCcx = vec4(pos.xy, depth, 1.0);
  /* Transform elevation to height color map texture coordinate: */
  float elevation = dot(basePlaneEq, vertexCcx);
  depthfrag = elevation * heightColorMapTransformation.x + heightColorMapTransformation.y;
  /* Transform vertex to proj coordinates: */
  vec4 screenPos = kinectProjMatrix * vertexCcx;
  vec4 projectedPoint = screenPos / screenPos.z;
  projectedPoint.z = 0.0; projectedPoint.w = 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * projectedPoint;
}`;

export const HEIGHTMAP_FRAG = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D;
in float depthfrag;
out vec4 outputColor;
uniform sampler2D heightColorMapSampler;
uniform sampler2D pixelCornerElevationSampler; // Sampler for the half pixel texture
uniform float heightColorMapSize;             // 512 entries (ColorMap::numEntries)
uniform float contourLineFactor;
uniform int drawContourLines;
void main() {
  vec2 depthPos = vec2(depthfrag / heightColorMapSize, 0.5);
  vec4 color = texture(heightColorMapSampler, depthPos); // colormap converted depth
  if (drawContourLines == 1) {
    // Contour line computation
    /* Calculate the contour line interval containing each pixel corner by evaluating the half-pixel offset elevation texture: */
    ivec2 p = ivec2(gl_FragCoord.xy);
    float corner0 = floor(texelFetch(pixelCornerElevationSampler, p, 0).r * contourLineFactor);
    float corner1 = floor(texelFetch(pixelCornerElevationSampler, p + ivec2(1, 0), 0).r * contourLineFactor);
    float corner2 = floor(texelFetch(pixelCornerElevationSampler, p + ivec2(0, 1), 0).r * contourLineFactor);
    float corner3 = floor(texelFetch(pixelCornerElevationSampler, p + ivec2(1, 1), 0).r * contourLineFactor);
    /* Find all pixel edges that cross at least one contour line: */
    int edgeMask = 0; int numEdges = 0;
    if (corner0 != corner1) { edgeMask += 1; ++numEdges; }
    if (corner2 != corner3) { edgeMask += 2; ++numEdges; }
    if (corner0 != corner2) { edgeMask += 4; ++numEdges; }
    if (corner1 != corner3) { edgeMask += 8; ++numEdges; }
    /* Check for all cases in which the pixel should be colored as a topographic contour line: */
    if (numEdges > 2 || edgeMask == 3 || edgeMask == 12 || (numEdges == 2 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) == 0.0)) {
      /* Topographic contour lines are rendered in black: */
      color = vec4(0.0, 0.0, 0.0, 1.0);
    }
  }
  outputColor = color;
}`;

// Not from Magic-Sand: the two small helpers the port needs to composite the boids layer (fboVehicles drawn over fboProjWindow).
export const BLIT_VERT = /* glsl */`
precision highp float;
in vec3 position; out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const BLIT_FRAG = /* glsl */`
precision highp float; precision highp sampler2D;
uniform sampler2D src; in vec2 vUv; out vec4 outputColor;
void main() { outputColor = textureLod(src, vUv, 0.0); }`;
export const SHAPES_VERT = /* glsl */`
precision highp float;
uniform mat4 modelViewMatrix, projectionMatrix;
in vec3 position; in vec4 color; out vec4 vCol;
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() { vCol = vec4(lin(color.rgb), color.a); gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy, 0.0, 1.0); }`;
export const SHAPES_FRAG = /* glsl */`
precision highp float;
in vec4 vCol; out vec4 outputColor;
void main() { outputColor = vCol; }`;
