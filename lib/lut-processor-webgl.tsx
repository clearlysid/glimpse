import { forwardRef, useImperativeHandle, useRef } from "react";
import { WebView } from "react-native-webview";
import { StyleSheet } from "react-native";
import { LUT3D } from "./lut-parser";

export interface WebGLProcessorRef {
  processImage: (imageBase64: string) => Promise<string>;
}

interface Props {
  lut: LUT3D | null;
}

const createHTML = (lutData: number[], lutSize: number) => `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body { margin: 0; }
    canvas { display: none; }
  </style>
</head>
<body>
  <canvas id="canvas"></canvas>
  <script>
    const LUT_SIZE = ${lutSize};
    const LUT_DATA = new Float32Array([${lutData.join(",")}]);

    let gl, program, lutTexture;

    function initWebGL() {
      const canvas = document.getElementById("canvas");
      gl = canvas.getContext("webgl");
      if (!gl) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ error: "WebGL not supported" }));
        return false;
      }

      const vertexShader = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vertexShader, \`
        attribute vec2 a_position;
        attribute vec2 a_texCoord;
        varying vec2 v_texCoord;
        void main() {
          gl_Position = vec4(a_position, 0, 1);
          v_texCoord = a_texCoord;
        }
      \`);
      gl.compileShader(vertexShader);

      const fragmentShader = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fragmentShader, \`
        precision mediump float;
        varying vec2 v_texCoord;
        uniform sampler2D u_image;
        uniform sampler2D u_lut;
        uniform float u_lutSize;

        vec3 applyLUT(vec3 color) {
          float maxIdx = u_lutSize - 1.0;

          vec3 scaled = color * maxIdx;
          vec3 idx0 = floor(scaled);
          vec3 idx1 = min(idx0 + 1.0, vec3(maxIdx));
          vec3 frac = scaled - idx0;

          float sliceSize = u_lutSize * u_lutSize;
          float texWidth = u_lutSize * u_lutSize * u_lutSize;

          // Sample 8 corners for trilinear interpolation
          float b0 = idx0.b, b1 = idx1.b;
          float g0 = idx0.g, g1 = idx1.g;
          float r0 = idx0.r, r1 = idx1.r;

          float i000 = (b0 * sliceSize + g0 * u_lutSize + r0 + 0.5) / texWidth;
          float i100 = (b0 * sliceSize + g0 * u_lutSize + r1 + 0.5) / texWidth;
          float i010 = (b0 * sliceSize + g1 * u_lutSize + r0 + 0.5) / texWidth;
          float i110 = (b0 * sliceSize + g1 * u_lutSize + r1 + 0.5) / texWidth;
          float i001 = (b1 * sliceSize + g0 * u_lutSize + r0 + 0.5) / texWidth;
          float i101 = (b1 * sliceSize + g0 * u_lutSize + r1 + 0.5) / texWidth;
          float i011 = (b1 * sliceSize + g1 * u_lutSize + r0 + 0.5) / texWidth;
          float i111 = (b1 * sliceSize + g1 * u_lutSize + r1 + 0.5) / texWidth;

          vec3 c000 = texture2D(u_lut, vec2(i000, 0.5)).rgb;
          vec3 c100 = texture2D(u_lut, vec2(i100, 0.5)).rgb;
          vec3 c010 = texture2D(u_lut, vec2(i010, 0.5)).rgb;
          vec3 c110 = texture2D(u_lut, vec2(i110, 0.5)).rgb;
          vec3 c001 = texture2D(u_lut, vec2(i001, 0.5)).rgb;
          vec3 c101 = texture2D(u_lut, vec2(i101, 0.5)).rgb;
          vec3 c011 = texture2D(u_lut, vec2(i011, 0.5)).rgb;
          vec3 c111 = texture2D(u_lut, vec2(i111, 0.5)).rgb;

          vec3 c00 = mix(c000, c100, frac.r);
          vec3 c01 = mix(c001, c101, frac.r);
          vec3 c10 = mix(c010, c110, frac.r);
          vec3 c11 = mix(c011, c111, frac.r);

          vec3 c0 = mix(c00, c10, frac.g);
          vec3 c1 = mix(c01, c11, frac.g);

          return mix(c0, c1, frac.b);
        }

        void main() {
          vec4 color = texture2D(u_image, v_texCoord);
          vec3 lutColor = applyLUT(color.rgb);
          gl_FragColor = vec4(lutColor, color.a);
        }
      \`);
      gl.compileShader(fragmentShader);

      program = gl.createProgram();
      gl.attachShader(program, vertexShader);
      gl.attachShader(program, fragmentShader);
      gl.linkProgram(program);
      gl.useProgram(program);

      // Create LUT texture
      lutTexture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lutTexture);

      const lutPixels = new Uint8Array(LUT_SIZE * LUT_SIZE * LUT_SIZE * 4);
      for (let i = 0; i < LUT_SIZE * LUT_SIZE * LUT_SIZE; i++) {
        lutPixels[i * 4] = Math.round(LUT_DATA[i * 3] * 255);
        lutPixels[i * 4 + 1] = Math.round(LUT_DATA[i * 3 + 1] * 255);
        lutPixels[i * 4 + 2] = Math.round(LUT_DATA[i * 3 + 2] * 255);
        lutPixels[i * 4 + 3] = 255;
      }

      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LUT_SIZE * LUT_SIZE * LUT_SIZE, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutPixels);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      return true;
    }

    function processImage(base64) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.getElementById("canvas");
          canvas.width = img.width;
          canvas.height = img.height;
          gl.viewport(0, 0, img.width, img.height);

          // Position buffer
          const posBuffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            -1, -1, 1, -1, -1, 1,
            -1, 1, 1, -1, 1, 1
          ]), gl.STATIC_DRAW);
          const posLoc = gl.getAttribLocation(program, "a_position");
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

          // TexCoord buffer
          const texBuffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            0, 1, 1, 1, 0, 0,
            0, 0, 1, 1, 1, 0
          ]), gl.STATIC_DRAW);
          const texLoc = gl.getAttribLocation(program, "a_texCoord");
          gl.enableVertexAttribArray(texLoc);
          gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 0, 0);

          // Image texture
          const imgTexture = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, imgTexture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

          // Set uniforms
          gl.uniform1i(gl.getUniformLocation(program, "u_image"), 0);
          gl.uniform1i(gl.getUniformLocation(program, "u_lut"), 1);
          gl.uniform1f(gl.getUniformLocation(program, "u_lutSize"), LUT_SIZE);

          // Rebind LUT texture
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, lutTexture);

          // Draw
          gl.drawArrays(gl.TRIANGLES, 0, 6);

          // Get result
          const result = canvas.toDataURL("image/jpeg", 0.95);
          resolve(result);
        };
        img.onerror = () => reject("Failed to load image");
        img.src = base64;
      });
    }

    initWebGL();

    window.addEventListener("message", async (e) => {
      try {
        const { id, imageBase64 } = JSON.parse(e.data);
        const result = await processImage(imageBase64);
        window.ReactNativeWebView.postMessage(JSON.stringify({ id, result }));
      } catch (err) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ error: err.toString() }));
      }
    });

    window.ReactNativeWebView.postMessage(JSON.stringify({ ready: true }));
  </script>
</body>
</html>
`;

export const WebGLProcessor = forwardRef<WebGLProcessorRef, Props>(
  ({ lut }, ref) => {
    const webViewRef = useRef<WebView>(null);
    const pendingRef = useRef<
      Map<string, { resolve: (v: string) => void; reject: (e: Error) => void }>
    >(new Map());
    const readyRef = useRef(false);

    useImperativeHandle(ref, () => ({
      processImage: (imageBase64: string) => {
        return new Promise((resolve, reject) => {
          if (!readyRef.current) {
            reject(new Error("WebGL not ready"));
            return;
          }
          const id = Date.now().toString();
          pendingRef.current.set(id, { resolve, reject });
          webViewRef.current?.postMessage(JSON.stringify({ id, imageBase64 }));
        });
      },
    }));

    const handleMessage = (event: { nativeEvent: { data: string } }) => {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.ready) {
        readyRef.current = true;
        return;
      }
      if (data.error) {
        console.error("WebGL error:", data.error);
        return;
      }
      const pending = pendingRef.current.get(data.id);
      if (pending) {
        pending.resolve(data.result);
        pendingRef.current.delete(data.id);
      }
    };

    const html = lut ? createHTML(Array.from(lut.data), lut.size) : "";

    if (!lut) return null;

    return (
      <WebView
        ref={webViewRef}
        source={{ html }}
        style={styles.hidden}
        onMessage={handleMessage}
        javaScriptEnabled
        originWhitelist={["*"]}
      />
    );
  },
);

const styles = StyleSheet.create({
  hidden: {
    position: "absolute",
    width: 0,
    height: 0,
    overflow: "hidden",
    pointerEvents: "none",
  },
});
