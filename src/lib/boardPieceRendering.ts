import { createContext } from 'react'

/** Board surfaces opt out of the interface's pixel rasterisation for piece art. */
export const SmoothBoardPiecesContext = createContext(false)
