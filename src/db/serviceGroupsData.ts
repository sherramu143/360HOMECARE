export interface ServiceGroupSeed {
  id: string;
  section: 'home' | 'beauty' | 'shops';
  name: string;
  shortName: string;
  mappedCategoryId: string;
  mappedServiceId: string;
  icon: string;
  color: string;
  bg: string;
  startingPrice: number;
  warrantyDays: number;
  subcategories: string[];
}

export const SERVICE_GROUPS_CATALOG: ServiceGroupSeed[] = [
  {
    "id": "electrical",
    "name": "Electrical Services",
    "shortName": "Electrical",
    "mappedCategoryId": "electrical",
    "mappedServiceId": "elec-switch-fan",
    "icon": "flash-outline",
    "color": "#D97706",
    "bg": "#FFF7E6",
    "startingPrice": 179,
    "warrantyDays": 30,
    "subcategories": [
      "Electrician",
      "Electrical Wiring",
      "Switch & Socket Repair",
      "Lighting Installation",
      "Fan Installation & Repair",
      "Inverter & UPS Installation",
      "Electrical Panel Repair",
      "Generator Services"
    ],
    "section": "home"
  },
  {
    "id": "plumbing",
    "name": "Plumbing Services",
    "shortName": "Plumbing",
    "mappedCategoryId": "plumbing",
    "mappedServiceId": "plumb-tap-leak",
    "icon": "water-outline",
    "color": "#0284C7",
    "bg": "#EEF4FF",
    "startingPrice": 199,
    "warrantyDays": 30,
    "subcategories": [
      "Plumber",
      "Pipe Installation & Repair",
      "Water Leakage Repair",
      "Tap & Faucet Repair",
      "Bathroom Plumbing",
      "Drainage Cleaning",
      "Water Tank Installation",
      "Water Heater Installation"
    ],
    "section": "home"
  },
  {
    "id": "cleaning",
    "name": "Cleaning Services",
    "shortName": "Cleaning",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "sparkles-outline",
    "color": "#059669",
    "bg": "#ECFDF3",
    "startingPrice": 499,
    "warrantyDays": 15,
    "subcategories": [
      "Full Home Cleaning",
      "Deep Cleaning",
      "Bathroom Cleaning",
      "Kitchen Cleaning",
      "Sofa Cleaning",
      "Carpet Cleaning",
      "Mattress Cleaning",
      "Window & Glass Cleaning",
      "Move-in / Move-out Cleaning",
      "Office Cleaning"
    ],
    "section": "home"
  },
  {
    "id": "ac-hvac",
    "name": "AC & HVAC Services",
    "shortName": "AC & HVAC",
    "mappedCategoryId": "ac",
    "mappedServiceId": "ac-jet-service",
    "icon": "snow-outline",
    "color": "#0F766E",
    "bg": "#ECFEFF",
    "startingPrice": 499,
    "warrantyDays": 30,
    "subcategories": [
      "AC Installation",
      "AC Repair",
      "AC Servicing",
      "AC Gas Refilling",
      "Duct Cleaning",
      "Heating System Repair",
      "Ventilation Services"
    ],
    "section": "home"
  },
  {
    "id": "carpentry",
    "name": "Carpentry & Furniture",
    "shortName": "Carpentry",
    "mappedCategoryId": "appliance",
    "mappedServiceId": "app-washer-repair",
    "icon": "hammer-outline",
    "color": "#B45309",
    "bg": "#FEF3C7",
    "startingPrice": 249,
    "warrantyDays": 30,
    "subcategories": [
      "Carpenter",
      "Furniture Repair",
      "Furniture Assembly",
      "Door Repair",
      "Window Repair",
      "Wardrobe Installation",
      "Modular Furniture",
      "Kitchen Cabinet Repair",
      "Bed & Sofa Repair"
    ],
    "section": "home"
  },
  {
    "id": "painting",
    "name": "Painting & Wall Services",
    "shortName": "Painting",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "color-palette-outline",
    "color": "#DB2777",
    "bg": "#FCE7F3",
    "startingPrice": 999,
    "warrantyDays": 90,
    "subcategories": [
      "Interior Painting",
      "Exterior Painting",
      "Wall Texture",
      "Wallpaper Installation",
      "Wall Crack Repair",
      "Waterproof Painting",
      "Wood Polishing",
      "Wall Putty Services"
    ],
    "section": "home"
  },
  {
    "id": "pest-control",
    "name": "Pest Control Services",
    "shortName": "Pest Control",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "bug-outline",
    "color": "#DC2626",
    "bg": "#FEF2F2",
    "startingPrice": 699,
    "warrantyDays": 60,
    "subcategories": [
      "General Pest Control",
      "Termite Control",
      "Cockroach Control",
      "Mosquito Control",
      "Bed Bug Control",
      "Rodent Control",
      "Ant Control",
      "Bird Netting"
    ],
    "section": "home"
  },
  {
    "id": "appliance-repair",
    "name": "Home Appliance Repair",
    "shortName": "Appliances",
    "mappedCategoryId": "appliance",
    "mappedServiceId": "app-washer-repair",
    "icon": "tv-outline",
    "color": "#7C3AED",
    "bg": "#F4F0FF",
    "startingPrice": 299,
    "warrantyDays": 45,
    "subcategories": [
      "Refrigerator Repair",
      "Washing Machine Repair",
      "Dishwasher Repair",
      "Microwave Repair",
      "Television Repair",
      "Water Purifier Repair",
      "Chimney Repair",
      "Geyser Repair",
      "Home Appliance Installation"
    ],
    "section": "home"
  },
  {
    "id": "interior-design",
    "name": "Interior Design & Decoration",
    "shortName": "Interior Design",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "easel-outline",
    "color": "#9333EA",
    "bg": "#FAF5FF",
    "startingPrice": 1499,
    "warrantyDays": 60,
    "subcategories": [
      "Interior Designers",
      "Home Decoration",
      "Modular Kitchen Design",
      "False Ceiling",
      "Lighting Design",
      "Space Planning",
      "Furniture Design",
      "Home Renovation"
    ],
    "section": "home"
  },
  {
    "id": "construction",
    "name": "Construction & Renovation",
    "shortName": "Construction",
    "mappedCategoryId": "plumbing",
    "mappedServiceId": "plumb-motor-check",
    "icon": "construct-outline",
    "color": "#EA580C",
    "bg": "#FFF1EC",
    "startingPrice": 1499,
    "warrantyDays": 90,
    "subcategories": [
      "Home Construction",
      "Civil Contractors",
      "Masonry Work",
      "Tile Installation",
      "Marble & Granite Work",
      "Flooring Services",
      "Bathroom Renovation",
      "Kitchen Renovation",
      "Roof Repair",
      "Structural Repair"
    ],
    "section": "home"
  },
  {
    "id": "doors-windows",
    "name": "Doors, Windows & Glass",
    "shortName": "Doors & Glass",
    "mappedCategoryId": "appliance",
    "mappedServiceId": "app-geyser-service",
    "icon": "browsers-outline",
    "color": "#0369A1",
    "bg": "#E0F2FE",
    "startingPrice": 349,
    "warrantyDays": 30,
    "subcategories": [
      "Door Installation",
      "Door Lock Repair",
      "Window Installation",
      "Glass Installation",
      "Aluminium Windows",
      "UPVC Windows",
      "Mosquito Mesh Installation",
      "Sliding Door Repair",
      "Garage Door Repair"
    ],
    "section": "home"
  },
  {
    "id": "water-sanitation",
    "name": "Water & Sanitation",
    "shortName": "Water & RO",
    "mappedCategoryId": "water_purifier",
    "mappedServiceId": "ro-filter-service",
    "icon": "beaker-outline",
    "color": "#2563EB",
    "bg": "#DBEAFE",
    "startingPrice": 399,
    "warrantyDays": 30,
    "subcategories": [
      "Water Tank Cleaning",
      "Water Purifier Installation",
      "RO Service",
      "Water Softener Installation",
      "Septic Tank Cleaning",
      "Drainage & Sewer Cleaning",
      "Borewell Services",
      "Sump Cleaning"
    ],
    "section": "home"
  },
  {
    "id": "security-smart-home",
    "name": "Security & Smart Home",
    "shortName": "Smart Home",
    "mappedCategoryId": "electrical",
    "mappedServiceId": "elec-mcb-inverter",
    "icon": "shield-checkmark-outline",
    "color": "#0F766E",
    "bg": "#CCFBF1",
    "startingPrice": 499,
    "warrantyDays": 60,
    "subcategories": [
      "CCTV Installation",
      "Security Alarm Installation",
      "Video Door Phones",
      "Smart Door Locks",
      "Home Automation",
      "Intercom Installation",
      "Motion Sensors",
      "Access Control Systems"
    ],
    "section": "home"
  },
  {
    "id": "gardening",
    "name": "Gardening & Outdoor Services",
    "shortName": "Gardening",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "leaf-outline",
    "color": "#16A34A",
    "bg": "#DCFCE7",
    "startingPrice": 399,
    "warrantyDays": 15,
    "subcategories": [
      "Gardening",
      "Lawn Maintenance",
      "Landscaping",
      "Tree Trimming",
      "Plant Maintenance",
      "Irrigation Installation",
      "Terrace Gardening",
      "Outdoor Cleaning"
    ],
    "section": "home"
  },
  {
    "id": "moving",
    "name": "Moving & Relocation",
    "shortName": "Packers & Movers",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "cube-outline",
    "color": "#B45309",
    "bg": "#FEF3C7",
    "startingPrice": 1499,
    "warrantyDays": 15,
    "subcategories": [
      "Packers & Movers",
      "Household Shifting",
      "Furniture Transportation",
      "Local Moving",
      "International Relocation",
      "Storage & Warehousing",
      "Packing Services",
      "Loading & Unloading"
    ],
    "section": "home"
  },
  {
    "id": "handyman",
    "name": "Home Installation & Handyman",
    "shortName": "Handyman",
    "mappedCategoryId": "electrical",
    "mappedServiceId": "elec-switch-fan",
    "icon": "build-outline",
    "color": "#475569",
    "bg": "#F1F5F9",
    "startingPrice": 199,
    "warrantyDays": 30,
    "subcategories": [
      "General Handyman",
      "TV Wall Mounting",
      "Curtain Installation",
      "Blind Installation",
      "Shelf Installation",
      "Picture & Mirror Hanging",
      "Furniture Assembly",
      "Wall Drilling",
      "Minor Home Repairs"
    ],
    "section": "home"
  },
  {
    "id": "laundry",
    "name": "Laundry & Household Care",
    "shortName": "Laundry",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "shirt-outline",
    "color": "#0284C7",
    "bg": "#E0F2FE",
    "startingPrice": 149,
    "warrantyDays": 7,
    "subcategories": [
      "Laundry Services",
      "Dry Cleaning",
      "Ironing Services",
      "Curtain Cleaning",
      "Sofa Cover Cleaning",
      "Carpet Washing",
      "Home Textile Cleaning"
    ],
    "section": "home"
  },
  {
    "id": "solar-energy",
    "name": "Solar & Energy Services",
    "shortName": "Solar & EV",
    "mappedCategoryId": "electrical",
    "mappedServiceId": "elec-mcb-inverter",
    "icon": "sunny-outline",
    "color": "#D97706",
    "bg": "#FEF9C3",
    "startingPrice": 699,
    "warrantyDays": 90,
    "subcategories": [
      "Solar Panel Installation",
      "Solar Panel Cleaning",
      "Solar Water Heaters",
      "Inverter Installation",
      "Battery Replacement",
      "Energy Audits",
      "EV Home Charger Installation"
    ],
    "section": "home"
  },
  {
    "id": "locksmith",
    "name": "Locksmith Services",
    "shortName": "Locksmith",
    "mappedCategoryId": "appliance",
    "mappedServiceId": "app-geyser-service",
    "icon": "key-outline",
    "color": "#334155",
    "bg": "#F1F5F9",
    "startingPrice": 249,
    "warrantyDays": 30,
    "subcategories": [
      "Door Lock Repair",
      "Lock Installation",
      "Key Duplication",
      "Smart Lock Installation",
      "Emergency Locksmith",
      "Safe & Locker Repair"
    ],
    "section": "home"
  },
  {
    "id": "salons",
    "section": "beauty",
    "name": "Salons & Hair Care",
    "shortName": "Salons",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "cut-outline",
    "color": "#DB2777",
    "bg": "#FCE7F3",
    "startingPrice": 249,
    "warrantyDays": 7,
    "subcategories": [
      "Men's Haircut & Styling",
      "Women's Haircut & Blowdry",
      "Beard Trim & Grooming",
      "Hair Colour & Highlights",
      "Keratin & Hair Spa",
      "Head Oil Massage"
    ]
  },
  {
    "id": "beauty-parlours",
    "section": "beauty",
    "name": "Beauty Parlours",
    "shortName": "Parlours",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "sparkles-outline",
    "color": "#BE185D",
    "bg": "#FFF1F2",
    "startingPrice": 399,
    "warrantyDays": 7,
    "subcategories": [
      "Bridal & Party Makeup",
      "Gold & Herbal Facial",
      "Threading & Eyebrows",
      "Full Arms & Legs Waxing",
      "Manicure & Pedicure",
      "Saree Draping & Styling"
    ]
  },
  {
    "id": "spas-wellness",
    "section": "beauty",
    "name": "Spas & Wellness",
    "shortName": "Spas",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "leaf-outline",
    "color": "#7C3AED",
    "bg": "#F3E8FF",
    "startingPrice": 799,
    "warrantyDays": 7,
    "subcategories": [
      "Full Body Relaxing Massage",
      "Deep Tissue & Pain Relief",
      "Aroma Therapy Spa",
      "Neck & Shoulder Relief",
      "Foot Reflexology"
    ]
  },
  {
    "id": "personal-care",
    "section": "beauty",
    "name": "Personal Care at Home",
    "shortName": "Personal Care",
    "mappedCategoryId": "cleaning",
    "mappedServiceId": "clean-kitchen-pest",
    "icon": "heart-outline",
    "color": "#0D9488",
    "bg": "#CCFBF1",
    "startingPrice": 299,
    "warrantyDays": 7,
    "subcategories": [
      "Skin Glow & Clean-up",
      "De-Tan & Face Pack",
      "At-Home Grooming Package",
      "Scalp & Dandruff Treatment",
      "Mehndi & Festive Styling"
    ]
  },
  {
    "id": "electronics-mobile",
    "section": "shops",
    "name": "Electronics & Mobile Repair",
    "shortName": "Mobile & Tech",
    "mappedCategoryId": "electrical",
    "mappedServiceId": "elec-switch-fan",
    "icon": "phone-portrait-outline",
    "color": "#2563EB",
    "bg": "#DBEAFE",
    "startingPrice": 299,
    "warrantyDays": 30,
    "subcategories": [
      "Smartphone Screen & Battery",
      "Laptop Servicing & SSD Upgrade",
      "Wi-Fi Router & Mesh Setup",
      "Printer & Scanner Repair",
      "Smart TV Software & Setup"
    ]
  },
  {
    "id": "hardware-spares",
    "section": "shops",
    "name": "Hardware & Spare Parts",
    "shortName": "Spares Shop",
    "mappedCategoryId": "plumbing",
    "mappedServiceId": "plumb-tap-leak",
    "icon": "hardware-chip-outline",
    "color": "#B45309",
    "bg": "#FEF3C7",
    "startingPrice": 149,
    "warrantyDays": 30,
    "subcategories": [
      "RO Filter & Membrane Kit",
      "Switches, MCB & Wiring Kit",
      "Taps, Angle Valves & Pipes",
      "Door Hinges & Hardware",
      "AC Remote & Stabilizer"
    ]
  },
  {
    "id": "appliance-parts",
    "section": "shops",
    "name": "Appliance Parts & Tools",
    "shortName": "Parts & Tools",
    "mappedCategoryId": "appliance",
    "mappedServiceId": "app-washer-repair",
    "icon": "build-outline",
    "color": "#0369A1",
    "bg": "#E0F2FE",
    "startingPrice": 199,
    "warrantyDays": 30,
    "subcategories": [
      "Washing Machine Inlet Pipes",
      "Chimney Baffle & Charcoal Filter",
      "Mixer Grinder Jar & Coupler",
      "Microwave Glass Plate & Fuse",
      "Geyser Thermostat & Element"
    ]
  },
  {
    "id": "decor-local-shops",
    "section": "shops",
    "name": "Home Decor & Local Shops",
    "shortName": "Local Shops",
    "mappedCategoryId": "appliance",
    "mappedServiceId": "app-geyser-service",
    "icon": "storefront-outline",
    "color": "#059669",
    "bg": "#D1FAE5",
    "startingPrice": 199,
    "warrantyDays": 15,
    "subcategories": [
      "Fresh Flowers & Bouquets",
      "Curtains, Rods & Blinds Shop",
      "Daily Needs & Puja Essentials",
      "Indoor Plants & Garden Pots",
      "Key Duplication Counter"
    ]
  }
];
