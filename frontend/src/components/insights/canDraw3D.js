// Whether this device has the graphics support three.js needs.
export function canDraw3D() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'))
  } catch {
    return false
  }
}
