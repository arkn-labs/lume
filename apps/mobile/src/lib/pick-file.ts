import { Alert, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import type { PickedFile } from './attachments';

type Source = 'camera' | 'photos' | 'files';

function fromImage(asset: ImagePicker.ImagePickerAsset): PickedFile {
  const mimeType = asset.mimeType ?? 'image/jpeg';
  return { uri: asset.uri, name: asset.fileName ?? `foto-${Date.now()}.${mimeType.split('/')[1] ?? 'jpg'}`, mimeType, size: asset.fileSize };
}

/** The camera asks for permission only when the person first uses it; a refusal is said, not thrown. */
async function pickFrom(source: Source): Promise<PickedFile[] | string> {
  if (source === 'files') {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    return result.canceled ? [] : result.assets.map(asset => ({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? 'application/octet-stream', size: asset.size }));
  }
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return 'Para fotografar um documento, permita o acesso à câmera nos Ajustes do aparelho.';
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
    return result.canceled ? [] : result.assets.map(fromImage);
  }
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.8 });
  return result.canceled ? [] : result.assets.map(fromImage);
}

/**
 * Android can close the app while the camera or gallery is open, which loses the photo. When the app
 * opens again, this returns what the person picked before it closed; elsewhere it returns nothing.
 */
export async function pendingPhotos(): Promise<PickedFile[]> {
  const result = await ImagePicker.getPendingResultAsync().catch(() => null);
  return result && 'assets' in result && !result.canceled && result.assets ? result.assets.map(fromImage) : [];
}

/**
 * Asks where the files come from and returns them, or the message to show. Android alerts take three
 * buttons at most, so there the alert closes with a tap outside instead of a Cancelar button.
 */
export function pickFiles(): Promise<PickedFile[] | string> {
  return new Promise(resolve => {
    const choose = (source: Source) => () => { pickFrom(source).then(resolve, () => resolve('Não foi possível abrir o arquivo. Tente novamente.')); };
    const buttons = [
      { text: 'Câmera', onPress: choose('camera') },
      { text: 'Fotos', onPress: choose('photos') },
      { text: 'Arquivo', onPress: choose('files') },
      ...(Platform.OS === 'ios' ? [{ text: 'Cancelar', style: 'cancel' as const, onPress: () => resolve([]) }] : []),
    ];
    Alert.alert('Anexar', undefined, buttons, { cancelable: true, onDismiss: () => resolve([]) });
  });
}

/** One PDF from the phone's files, as the web's file input that takes only PDFs; null when the person gives up. */
export async function pickPdf(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, name: asset.name, mimeType: asset.mimeType ?? 'application/pdf', size: asset.size } : null;
}
