// Current inventory, taken from coastaldreamcars.com on 2026-11-28.
// Photos still live on the old site's image host; move them to Supabase
// Storage (re-upload in the admin) before the old site is switched off.

const HOST = 'https://media.base44.com/images/public/6a53994fff9890d18b7307c9'
const ORIGINAL = 'https://base44.app/api/apps/6a53994fff9890d18b7307c9/files/mp/public/6a53994fff9890d18b7307c9'

const photo = (file) => {
  const stem = file.replace(/\.[^.]+$/, '')
  const sized = (w, h) =>
    `${HOST}/${file}/v1/fit/w_${w},h_${h},q_80,usm_0.66_1.00_0.01,enc_webp,quality_auto/${stem}.webp`
  return { url: sized(1536, 960), thumb: sized(768, 480), fallback: `${ORIGINAL}/${file}` }
}

const car = (c) => ({
  status: 'available',
  featured: false,
  was_price: null,
  description: '',
  features: [],
  scan: null,
  ...c,
  id: c.stock,
  slug: `${c.year}-${c.make}-${c.model}-${c.stock}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  photos: c.photos.map(photo),
})

export const SEED = [
  car({
    stock: 'STK-818674', vin: 'ZPBUB3ZL2RLA27988', year: 2024, make: 'Lamborghini', model: 'Urus', trim: 'S',
    price: 199000, was_price: 220900, mileage: 41113, body: 'SUV', transmission: '8-speed automatic',
    fuel: 'Gasoline', engine: '4.0L twin-turbo V8', drivetrain: 'AWD', exterior: 'Blu Cepheus', interior: 'Black',
    featured: true,
    description: 'Blu Cepheus Urus S with nearly $60,000 in factory options, a panoramic roof, full-body paint protection film and a starlight headliner.',
    features: ['Blu Cepheus factory paint', 'Full-body paint protection film', 'Starlight headliner with illuminated Lamborghini logo', 'Panoramic roof', 'Carbon fiber interior trim', '21-inch Asterope wheels', 'Red brake calipers', 'Ambient Light Package', 'Advanced 3D audio', 'Black chrome exhaust'],
    photos: ['82cafedc2_IMG_7500.jpg', 'e8addb195_IMG_7501.jpg', 'c26a72a3c_IMG_7502.jpg', '3f2ca6a89_IMG_7519.jpg', '57baddd87_IMG_7520.jpg', 'cbae366a7_IMG_7522.jpg', '8bf8d64b1_IMG_7523.jpg', 'bb8266e4b_IMG_7524.jpg', 'c3b073332_IMG_7503.jpg', '15b51cb9a_IMG_7504.jpg'],
  }),
  car({
    stock: 'STK-589058', vin: 'SCA665C55FUX85167', year: 2015, make: 'Rolls-Royce', model: 'Wraith', trim: '',
    price: 156835, mileage: 16148, body: 'Coupe', transmission: '8-speed automatic',
    fuel: 'Gasoline', engine: '6.6L twin-turbo V12', drivetrain: 'RWD', exterior: 'Black Diamond', interior: 'Black',
    featured: true,
    description: 'Black Diamond Wraith with 16,100 miles. Clean title, no accidents on the CARFAX, fully serviced in October, and both umbrellas are still in the doors.',
    features: ['21-inch split-spoke wheels', 'Paint protection film on the front half', 'Black leather with contrast piping', 'Piano Black veneer', 'Monogrammed headrests', 'Both Rolls-Royce umbrellas', 'Heated and ventilated front seats', 'Head-up display', 'Adaptive headlights'],
    photos: ['36a7d67ae9d81105a7993d5f6c0ab9e7_IMG_1259_studio.jpg', '26acb3db01b198700b175eb541f0d0cc_IMG_1122_studio.jpg', '5d90a026e6abe97a8439a91aadb8e646_studio_front_three_quarter.jpg', 'ae9ee40cbaddb6205739b07057eb0555_studio_side_profile_1.jpg', '6f54f040e84ed2516799c02ca60105ab_IMG_1128_studio.jpg', '765a905ff2c7a0e78ce78acc23a21068_IMG_1129_studio.jpg', '1db6e25e02026630b9a923d054bab9c6_IMG_1131_studio.jpg', 'faa7082e47ac819b66e9d44715e4d58c_studio_side_profile_2.jpg', '9e0870569d5214b0703c172adb9eb261_studio_front.jpg', '57cca2bd79b0f2ded5c0c80402fd95d0_IMG_1280_studio.jpg'],
  }),
  car({
    stock: 'STK-456938', vin: 'SBM13DAA0HW001272', year: 2017, make: 'McLaren', model: '570S', trim: '',
    price: 139995, was_price: 146299, mileage: 21261, body: 'Coupe', transmission: '7-speed dual-clutch',
    fuel: 'Gasoline', engine: '3.8L twin-turbo V8', drivetrain: 'RWD', exterior: 'Ice Silver', interior: 'Black',
    featured: true,
    description: 'Ice Silver 570S, fully serviced, with full-body PPF, new tires and a new battery.',
    features: ['Full-body paint protection film', 'New tires', 'Fully serviced', 'New battery', 'Mid-engine layout'],
    photos: ['5769ff486_IMG_1688.jpeg', 'd686a170d_IMG_1690.jpeg', '0c1b76a5f_IMG_1691.jpeg', '276b3471c_IMG_1692.jpeg', '55ed9b7d1_IMG_1693.jpeg', '6d1d32a3c_IMG_1694.jpeg', '2a3d5a3c7_IMG_1696.jpeg', 'c8d36f555_IMG_1697.jpeg', '59c627569_IMG_1698.jpeg', '7fe9a9ae0_IMG_1700.jpeg'],
  }),
  car({
    stock: 'STK-168286', vin: 'ZFFYT53A440134674', year: 2004, make: 'Ferrari', model: '360', trim: 'Spider F1',
    price: 136297, mileage: 18551, body: 'Convertible', transmission: '6-speed F1 automated manual',
    fuel: 'Gasoline', engine: '3.6L V8', drivetrain: 'RWD', exterior: 'Titanium', interior: 'Dark Blue',
    description: '360 Spider F1 with its original window sticker ($204,499 MSRP). Timing belt service done in 2024, plus cooling system and fuel pump work: more than $18,000 in documented maintenance since September 2024.',
    features: ['Daytona-style leather seats', 'Electric seats', 'Scuderia Ferrari fender shields', 'Challenge-style grilles front and rear', 'Leather upper dashboard', 'Leather rear shelf and door moldings', 'Factory 6-CD changer'],
    photos: ['a1a49cb5a_IMG_0728.jpg', '372c45e98_IMG_0729.jpg', '2de4d2e62_IMG_0730.jpg', '986266661_IMG_0731.jpg', '8600c4230_IMG_0732.jpg', 'ff01e05c8_IMG_0733.jpg', '28c1e6647_IMG_0734.jpg', 'a4b784684_IMG_0735.jpg', '1d3f5dc07_IMG_0736.jpg', '26c88c9b1_IMG_0737.jpg'],
  }),
  car({
    stock: 'STK-683217', vin: 'WP0AA2A97MS205142', year: 2021, make: 'Porsche', model: '911', trim: 'Carrera',
    price: 113997, mileage: 45646, body: 'Coupe', transmission: '8-speed PDK',
    fuel: 'Gasoline', engine: '3.0L twin-turbo flat-six', drivetrain: 'RWD', exterior: 'Miami Blue wrap over Black', interior: 'Tan',
    description: '992 Carrera wrapped in Miami Blue over the original Black paint, with a Tan interior and the 8-speed PDK.',
    features: ['379 hp, 331 lb-ft', '8-speed PDK', 'Miami Blue wrap', 'Original Black paint underneath', 'Tan interior'],
    photos: ['bdbdfb37f_IMG_0958.jpg', '550ed595d_IMG_0959.jpg', '59a449c56_IMG_0960.jpg', '41c85d5af_IMG_0961.jpg', 'ba9e76968_IMG_0962.jpg', '4ed0f2464_IMG_0963.jpg', 'e5e1fbd76_IMG_0964.jpg', 'c1e433d75_IMG_0965.jpg', '70908c69c_IMG_0966.jpg', '68ee6ffb0_IMG_0967.jpg'],
  }),
  car({
    stock: 'STK-079884', vin: 'WBS43AY01PFN96061', year: 2023, make: 'BMW', model: 'M3', trim: 'Competition xDrive',
    price: 84999, mileage: 9501, body: 'Sedan', transmission: '8-speed M Steptronic',
    fuel: 'Gasoline', engine: '3.0L twin-turbo inline-six', drivetrain: 'AWD', exterior: 'Black', interior: 'Black',
    description: 'G80 M3 Competition xDrive with 9,501 miles, black over black, with full-car paint protection film.',
    features: ['503 hp, 479 lb-ft', 'Full-car paint protection film', 'M Sport differential', 'Adaptive M suspension', 'M Sport seats', 'Harman Kardon surround sound', 'Live Cockpit Professional', '19-inch front, 20-inch rear M wheels'],
    photos: ['365dec488_IMG_0476.jpg', 'f8d25785f_IMG_0477.jpg', '04cf04a1a_IMG_0478.jpg', 'd7d1b07f5_IMG_0479.jpg', 'd4bef1c7b_IMG_0480.jpg', 'b653221c5_IMG_0481.jpg', 'defd55ba0_IMG_0482.jpg', '96cc2cfaf_IMG_0483.jpg', 'e5dea2614_IMG_0484.jpg', 'e429100d0_IMG_0485.jpg'],
  }),
  car({
    stock: 'STK-739578', vin: 'SALE2FEU6S2447298', year: 2025, make: 'Land Rover', model: 'Defender', trim: '130 X-Dynamic SE',
    price: 84795, mileage: 10700, body: 'SUV', transmission: 'Automatic',
    fuel: 'Gasoline', engine: '3.0L inline-six', drivetrain: 'AWD', exterior: 'Black', interior: 'Tan',
    description: 'One-owner Defender 130 with a clean CARFAX, full-body PPF (satin on the paint, gloss on the black trim), a tan interior and air suspension.',
    features: ['One owner', 'Clean CARFAX', 'Full-body satin paint protection film', 'Gloss PPF on black trim', 'Air suspension', 'Three rows'],
    photos: ['c30a7a6ae_IMG_5321.JPG', '0dd481bd2_IMG_5315.JPG', '5bdb903f7_IMG_5316.JPG', '34a92ff60_IMG_5317.JPG', 'e971d6401_IMG_5318.JPG', '1b698a3a3_IMG_5320.JPG', 'c6dfa28c8_IMG_5319.JPG', 'bccbf210a_IMG_5323.JPG', 'cd08f4644_IMG_5325.JPG', '8c7e39757_IMG_5328.JPG'],
  }),
  car({
    stock: 'STK-337628', vin: 'WDDYJ7HA6HA010629', year: 2017, make: 'Mercedes-AMG', model: 'GT', trim: '',
    price: 64950, was_price: 68375, mileage: 31000, body: 'Coupe', transmission: '7-speed dual-clutch',
    fuel: 'Gasoline', engine: '4.0L twin-turbo V8', drivetrain: 'RWD', exterior: 'Magnetite Black Metallic', interior: 'Black Nappa',
    description: 'Tuned AMG GT with downpipes and a professional dyno tune: 630.5 hp and 639.0 lb-ft, with the dyno sheet to show for it.',
    features: ['630.5 hp / 639.0 lb-ft on the dyno', 'Upgraded downpipes', 'Professional ECU dyno tune', 'Limited-slip differential', 'Adaptive coilover suspension', 'AMG forged 19 and 20-inch wheels', 'Rear wing', 'Burmester sound system', 'Heated power seats'],
    photos: ['d02e4410e_IMG_8881.jpg', '8be742093_IMG_8883.jpg', '3a5cb8aaf_IMG_8884.jpg', 'd696bfe9c_IMG_8885.jpg', '365ab5eb6_IMG_8886.jpg', '6513b79aa_IMG_8887.jpg', 'b4d8717e4_IMG_8888.jpg', '1deaa8d3f_IMG_8889.jpg', '57cfb3a5a_IMG_8895.jpg', '48ffb7fd2_IMG_8896.jpg'],
  }),
  car({
    stock: 'STK-829193', vin: '1FTEW1EF7HFA28085', year: 2017, make: 'Ford', model: 'F-150', trim: 'Shelby SuperCrew',
    price: 54495, was_price: 56995, mileage: 41282, body: 'Truck', transmission: '6-speed automatic',
    fuel: 'Gasoline', engine: 'Supercharged 5.0L V8', drivetrain: '4WD', exterior: 'Black', interior: 'Brown',
    description: 'Supercharged Shelby F-150 with performance, cosmetic and interior upgrades.',
    features: ['Factory supercharger', 'Upgraded air intake', 'Upgraded cooling system', 'E85 tune with flex fuel module', 'Dual exhaust', 'Diamond-pattern leather seats', 'Brembo brakes', 'Fox Racing suspension'],
    photos: ['1dcf94dee_IMG_9042.jpeg', '3632f8300_IMG_9043.jpeg', 'd25796450_IMG_9044.jpeg', 'ea35238bd_IMG_9045.jpeg', 'fd4261ad9_IMG_9047.jpeg', '90cc32a50_IMG_9050.jpeg', '1d19c4f44_IMG_9054.jpeg', '6949ccfb4_IMG_9055.jpeg'],
  }),
  car({
    stock: 'STK-332373', vin: '5YJXCDE25MF322213', year: 2021, make: 'Tesla', model: 'Model X', trim: 'Long Range Plus',
    price: 46450, was_price: 47950, mileage: 37424, body: 'SUV', transmission: 'Single-speed',
    fuel: 'Electric', engine: 'Dual electric motors', drivetrain: 'AWD', exterior: 'White', interior: 'Black',
    description: 'White Model X Long Range Plus with all-wheel drive and falcon wing doors.',
    features: ['Dual motors', 'Falcon wing rear doors', 'Panoramic windshield', 'Heated front and rear seats', 'Premium audio'],
    photos: ['45675016c_IMG_9746.jpg', 'f10a1fb18_IMG_9749.jpg', '773d91f8e_IMG_9750.jpg', '0db8b3e0f_IMG_9755.jpg', '5b2a5599b_IMG_9756.jpg', 'ed992c704_IMG_9757.jpg', '1484c8b76_IMG_9758.jpg', 'b6fb06d9e_IMG_9759.jpg'],
  }),
  car({
    stock: 'STK-988036', vin: '1G1FH1R74K0151119', year: 2019, make: 'Chevrolet', model: 'Camaro', trim: '2SS',
    price: 34550, was_price: 36000, mileage: 79578, body: 'Coupe', transmission: 'Automatic',
    fuel: 'Gasoline', engine: '6.2L LT1 V8', drivetrain: 'RWD', exterior: 'Rally Yellow', interior: 'Black',
    description: 'Rally Yellow 2SS with a cammed and tuned LT1.',
    features: ['Texas Speed Stage 1 V2 camshaft', 'Roto-Fab cold air intake', 'AFM/DOD delete', 'VVT phaser lockout', 'Upgraded valve springs', 'Chromoly pushrods', 'Custom engine tune', 'Carbon fiber hood'],
    photos: ['3fd738501_IMG_9573.jpg', '7e4d7e546_IMG_9400.jpg', 'a4d1a57a4_IMG_9399.jpg', 'ed61fa487_IMG_9398.jpg', '6914855cf_IMG_9397.jpg', 'a405b7a7c_IMG_9394.jpg', '857b8c026_IMG_9395.jpg', 'd7e36ad56_IMG_9569.jpg'],
  }),
  car({
    stock: 'STK-277965', vin: 'WAUB4AF47KA118277', year: 2019, make: 'Audi', model: 'S4', trim: 'Premium Plus',
    price: 34350, was_price: 35490, mileage: 36650, body: 'Sedan', transmission: 'Automatic',
    fuel: 'Gasoline', engine: '3.0L turbo V6', drivetrain: 'AWD', exterior: 'Quantum Gray', interior: 'Black',
    description: 'Clean-title S4 with Stage 2 engine and transmission tunes, exhaust, lowering springs and front-end PPF.',
    features: ['Integrated Engineering Stage 2 ECU and TCU tunes', 'IE catted downpipe', 'AWE Touring exhaust', '034Motorsport Dynamic+ lowering springs', 'Maxton front splitter and side skirts', 'SunTek Ultra PPF on the full front', 'Gtechniq ceramic coatings'],
    photos: ['0095643dc_IMG_8281.jpeg', '8106da436_IMG_8282.jpeg', '61af18abd_IMG_8283.jpeg', '425b140e1_IMG_8284.jpeg', 'a219aea42_IMG_8285.jpeg', 'f2a479864_IMG_8286.jpeg', 'e830f81a5_IMG_8287.jpeg', '0fa4fb90c_IMG_8288.jpeg'],
  }),
]
