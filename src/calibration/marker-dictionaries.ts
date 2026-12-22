import { AR } from 'js-aruco2'
import 'js-aruco2/src/dictionaries/aruco_5x5_1000.js'

/** ARUCO is what Rotera prints; OpenCV's DICT_5X5_100 is common on sheets from other tools. */
export type MarkerDictionary = 'ARUCO' | 'DICT_5X5_100'

export const MARKER_DICTIONARIES: MarkerDictionary[] = ['ARUCO', 'DICT_5X5_100']

// The first 100 codes of the set of 1000 differ in at least 7 bits, against 5 for the whole set
const { nBits, codeList } = AR.DICTIONARIES.ARUCO_5X5_1000
AR.DICTIONARIES.DICT_5X5_100 = { nBits, tau: null, codeList: codeList.slice(0, 100) }
