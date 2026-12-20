import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

export const canShareImage = true;

/** Saves the view as a picture and opens the share sheet (Messages, Instagram, Photos...). */
export async function shareViewAsImage(view: RefObject<ComponentRef<typeof View> | null>): Promise<void> {
  const uri = await captureRef(view, { format: 'png', quality: 1, result: 'tmpfile' });
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Share your rank' });
}
