// Values used on more than one page.
export const VIT_CHENNAI = { lat: 12.8406, lng: 80.1534 }
export const RADII_KM = [2, 5, 10, 20] // search distances a customer can choose

// Pack sizes a customer can compare, by what is sold by weight, volume or count.
const SIZES = [
  ['100 g', '250 g', '500 g', '1 kg', '2 kg', '5 kg'],
  ['200 ml', '500 ml', '1 l', '2 l', '5 l'],
  ['1 pc', '6 pc', '1 dozen'],
]
export const sizesLike = (unit) => SIZES.find((sizes) => sizes.includes(unit)) || []
