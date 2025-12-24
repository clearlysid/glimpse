import { View, Text, StyleSheet, Pressable, Platform } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as MediaLibrary from "expo-media-library";
import * as Linking from "expo-linking";
import * as IntentLauncher from "expo-intent-launcher";
import { File, Paths } from "expo-file-system";
import { Asset } from "expo-asset";
import { useRef, useEffect, useState } from "react";
import { parseCubeFile, LUT3D } from "../lib/lut-parser";
import { WebGLProcessor, WebGLProcessorRef } from "../lib/lut-processor-webgl";

export default function CameraScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [mediaPermission, requestMediaPermission] = MediaLibrary.usePermissions(
    { writeOnly: true },
  );
  const cameraRef = useRef<CameraView>(null);
  const processorRef = useRef<WebGLProcessorRef>(null);
  const [lut, setLut] = useState<LUT3D | null>(null);

  useEffect(() => {
    (async () => {
      const asset = Asset.fromModule(require("../assets/luts/Gold.cube"));
      await asset.downloadAsync();
      if (asset.localUri) {
        const response = await fetch(asset.localUri);
        const content = await response.text();
        setLut(parseCubeFile(content));
      }
    })();
  }, []);

  if (!permission || !mediaPermission) {
    return <View style={styles.container} />;
  }

  if (!permission.granted || !mediaPermission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>
          Camera and media library permissions required
        </Text>
        <Text
          style={styles.permissionButton}
          onPress={() => {
            requestPermission();
            requestMediaPermission();
          }}
        >
          Grant Permissions
        </Text>
      </View>
    );
  }

  const takePicture = async () => {
    try {
      const photo = await cameraRef.current?.takePictureAsync({
        shutterSound: false,
        base64: true,
      });
      if (photo?.base64 && processorRef.current) {
        const dataUri = `data:image/jpeg;base64,${photo.base64}`;
        const processed = await processorRef.current.processImage(dataUri);

        // Save processed image
        const base64Data = processed.replace(/^data:image\/\w+;base64,/, "");
        const file = new File(Paths.cache, `processed_${Date.now()}.jpg`);
        file.write(base64Data, { encoding: "base64" });
        await MediaLibrary.saveToLibraryAsync(file.uri);
        file.delete();

        console.log("Photo processed and saved");
      }
    } catch (e) {
      console.error("Capture error:", e);
    }
  };

  const openGallery = () => {
    if (Platform.OS === "ios") {
      Linking.openURL("photos-redirect://");
    } else {
      IntentLauncher.startActivityAsync("android.intent.action.VIEW", {
        type: "image/*",
      });
    }
  };

  const openSettings = () => {
    console.log("Settings pressed");
  };

  return (
    <View style={styles.container}>
      <CameraView style={styles.camera} facing="back" ref={cameraRef}>
        <WebGLProcessor ref={processorRef} lut={lut} />
      </CameraView>
      <View style={styles.buttonContainer}>
        <Pressable style={styles.iconButton} onPress={openGallery}>
          <Text style={styles.icon}>🖼</Text>
        </Pressable>
        <Pressable style={styles.captureButton} onPress={takePicture}>
          <View style={styles.captureButtonInner} />
        </Pressable>
        <Pressable style={styles.iconButton} onPress={openSettings}>
          <Text style={styles.icon}>⚙️</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000",
    paddingTop: 32,
    gap: 16,
  },
  camera: {
    flex: 1,
    borderRadius: 28,
    overflow: "hidden",
  },
  buttonContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 40,
    paddingBottom: 28,
  },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  icon: {
    fontSize: 24,
  },
  captureButton: {
    width: 64,
    height: 64,
    borderRadius: 40,
    backgroundColor: "rgba(255,255,255,0.3)",
    justifyContent: "center",
    alignItems: "center",
  },
  captureButtonInner: {
    width: 48,
    height: 48,
    borderRadius: 33,
    backgroundColor: "#fff",
  },
  text: {
    color: "#fff",
    fontSize: 18,
    textAlign: "center",
    marginTop: 100,
  },
  permissionButton: {
    color: "#0af",
    fontSize: 18,
    textAlign: "center",
    marginTop: 20,
  },
});
