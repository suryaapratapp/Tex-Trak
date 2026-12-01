// A second reader for line barcodes, used on narrow strips of the picture. It uses the other method the bundled
// library ships with, which judges brightness line by line.
import * as ZXing from 'html5-qrcode/third_party/zxing-js.umd'

/* eslint-disable @typescript-eslint/no-explicit-any */
const Z = ZXing as any
const hints = new Map<unknown, unknown>([[Z.DecodeHintType.POSSIBLE_FORMATS, ['EAN_13', 'EAN_8', 'UPC_A', 'UPC_E', 'CODE_128', 'CODE_39', 'CODE_93', 'ITF', 'CODABAR'].map((f) => Z.BarcodeFormat[f])], [Z.DecodeHintType.TRY_HARDER, true]])

/** A line barcode in the picture, or null. */
export function readLines(canvas: HTMLCanvasElement): string | null {
  try {
    const bitmap = new Z.BinaryBitmap(new Z.GlobalHistogramBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)))
    return (new Z.MultiFormatReader(false, hints).decode(bitmap, hints)?.text as string) ?? null
  } catch { return null }
}
