import type {
  Article,
  FaqItem,
  GalleryItem,
  MapPoint,
  SiteSettings,
  Unit,
  VirtualTourRoom,
} from '../types';

export const IMG_HERO = '/src/assets/images/hero_nusa_karya_estate_1795779354472.jpg';
export const IMG_UNIT_ARSA = '/src/assets/images/unit_arsa_120_1795779353360.jpg';
export const IMG_UNIT_KIRANA = '/src/assets/images/unit_kirana_165_1795779354588.jpg';
export const IMG_UNIT_SENJA = '/src/assets/images/unit_senja_90_1795779353511.jpg';
export const IMG_PANO_LIVING = '/src/assets/images/pano_living_room_1795779354081.jpg';
export const IMG_PANO_KITCHEN = '/src/assets/images/pano_kitchen_dining_1795779354409.jpg';
export const IMG_PANO_BEDROOM = '/src/assets/images/pano_master_bedroom_1795779354403.jpg';
export const IMG_PANO_GARDEN = '/src/assets/images/pano_garden_terrace_1795779354961.jpg';
export const IMG_CLUBHOUSE = '/src/assets/images/blog_clubhouse_architecture_1795779355431.jpg';

const buildStandardTourRooms = (prefix: string): VirtualTourRoom[] => [
  {
    roomId: `${prefix}-living`,
    roomName: 'Ruang Tamu Tropis',
    panoramaUrl: IMG_PANO_LIVING,
    description:
      'Ruang keluarga berplafon kayu ek setinggi 3,6 meter dengan bukaan kaca penuh menuju taman samping.',
    initialYawDeg: 10,
    hotspots: [
      {
        id: `${prefix}-hs-1`,
        label: 'Menuju Dapur & Ruang Makan',
        targetRoomId: `${prefix}-kitchen`,
        yawDeg: 45,
        pitchDeg: -4,
      },
      {
        id: `${prefix}-hs-2`,
        label: 'Keluar ke Teras Taman',
        targetRoomId: `${prefix}-garden`,
        yawDeg: -55,
        pitchDeg: -6,
      },
    ],
  },
  {
    roomId: `${prefix}-kitchen`,
    roomName: 'Dapur & Ruang Makan',
    panoramaUrl: IMG_PANO_KITCHEN,
    description:
      'Konsep ruang makan terbuka dengan meja pulau marmer alam dan pencahayaan jendela tinggi alami.',
    initialYawDeg: -15,
    hotspots: [
      {
        id: `${prefix}-hs-3`,
        label: 'Kembali ke Ruang Tamu',
        targetRoomId: `${prefix}-living`,
        yawDeg: 155,
        pitchDeg: -5,
      },
      {
        id: `${prefix}-hs-4`,
        label: 'Naik ke Kamar Tidur Utama',
        targetRoomId: `${prefix}-bedroom`,
        yawDeg: -38,
        pitchDeg: 8,
      },
    ],
  },
  {
    roomId: `${prefix}-bedroom`,
    roomName: 'Kamar Tidur Utama',
    panoramaUrl: IMG_PANO_BEDROOM,
    description:
      'Kamar utama lantai dua beraksen panel jati hangat, ruang ganti tersembunyi, dan balkon pribadi.',
    initialYawDeg: 0,
    hotspots: [
      {
        id: `${prefix}-hs-5`,
        label: 'Turun ke Ruang Tamu',
        targetRoomId: `${prefix}-living`,
        yawDeg: -140,
        pitchDeg: -10,
      },
      {
        id: `${prefix}-hs-6`,
        label: 'Lihat Teras Taman Bawah',
        targetRoomId: `${prefix}-garden`,
        yawDeg: 70,
        pitchDeg: -12,
      },
    ],
  },
  {
    roomId: `${prefix}-garden`,
    roomName: 'Teras Taman & Kolam',
    panoramaUrl: IMG_PANO_GARDEN,
    description:
      'Area santai belakang rumah berlapis batu andesit, pergola kayu bengkirai, dan kolam refleksi privat.',
    initialYawDeg: 20,
    hotspots: [
      {
        id: `${prefix}-hs-7`,
        label: 'Masuk ke Ruang Tamu',
        targetRoomId: `${prefix}-living`,
        yawDeg: -115,
        pitchDeg: -3,
      },
      {
        id: `${prefix}-hs-8`,
        label: 'Masuk ke Area Dapur',
        targetRoomId: `${prefix}-kitchen`,
        yawDeg: 110,
        pitchDeg: -2,
      },
    ],
  },
];

export const GOOGLE_MAPS_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3957.1847985723903!2d110.4801682!3d-7.333131999999999!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x2e7a79006160c7dd%3A0x74d3f73891f16b8!2sPerumahan%20Kemala%20Nawasena%20Residence%20Salatiga!5e0!3m2!1sen!2sid!4v1795781794507!5m2!1sen!2sid';

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  developerName: 'Kemala Nawasena Residence',
  logoUrl: '',
  tagline: 'Arsitektur Tropis Modern di Koridor Sejuk Salatiga, Jawa Tengah',
  heroHeadline: 'Hunian Berkelanjutan dengan Panorama Asri & Kenyamanan Salatiga',
  heroSubheadline:
    'Dikembangkan oleh Kemala Nawasena Residence di kawasan Sidomukti, Salatiga, Jawa Tengah—menghadirkan klaster privat berventilasi silang, ruang terbuka 42%, serta inspeksi tur virtual 360° di setiap unit.',
  officeAddress: 'Jl. Lingkar Selatan KM 4,5, Sidomukti, Kota Salatiga, Jawa Tengah 50724',
  whatsappNumber: '6281188990024',
  marketingContacts: [
    {
      id: 'mkt-raka',
      name: 'Raka Pratama',
      whatsappNumber: '6281188990024',
    },
    {
      id: 'mkt-sinta',
      name: 'Sinta Maharani',
      whatsappNumber: '6281226677880',
    },
    {
      id: 'mkt-budi',
      name: 'Budi Santoso',
      whatsappNumber: '6281390011223',
    },
  ],
  contactEmail: 'konsultasi@kemalanawasena.id',
  operatingHours: 'Setiap Hari · 09.00 – 17.30 WIB',
  mapsExternalUrl: 'https://maps.google.com/?q=-7.333132,110.4801682',
  unitsDeliveredLabel: '340+ Unit',
  masterplanAreaLabel: '24 Hektar',
  greenSpaceLabel: '42% Area Hijau',
  showUnitAvailability: true,
  kprSettings: {
    annualInterestRatePercent: 6.5,
    minDpPercent: 10,
    defaultDpPercent: 20,
    maxDpPercent: 40,
    tenorOptionsYears: [10, 15, 20],
    defaultTenorYears: 15,
    rateNote: 'Suku bunga acuan KPR bank rekanan',
  },
};

export const DEFAULT_UNITS: Unit[] = [
  {
    id: 'unit-arsa-120',
    name: 'Arsa Residence 120',
    cluster: 'Klaster Arsa',
    typeLabel: 'Tipe 120/144',
    priceIdr: 2480000000,
    landAreaSqm: 120,
    buildingAreaSqm: 144,
    bedrooms: 3,
    bathrooms: 3,
    carports: 2,
    status: 'Tersedia',
    heroImage: IMG_UNIT_ARSA,
    galleryImages: [IMG_UNIT_ARSA, IMG_PANO_LIVING, IMG_PANO_KITCHEN, IMG_PANO_GARDEN],
    description:
      'Dirancang untuk keluarga modern yang mengutamakan pencahayaan alami sepanjang hari. Fasad batu travertin berpadu kisi-kisi kayu jati meredam panas matahari sore sekaligus menjaga privasi penghuni.',
    highlights: [
      'Sertifikat Hak Milik (SHM) & PBG Siap Akad',
      'Ketinggian plafon ruang utama 3,6 meter',
      'Panel surya atap siap pasang 3.300 Wp',
      'Sistem smart lock & utilitas kabel bawah tanah',
    ],
    virtualTourRooms: buildStandardTourRooms('arsa'),
    featured: true,
  },
  {
    id: 'unit-kirana-165',
    name: 'Kirana Corner 165',
    cluster: 'Klaster Kirana',
    typeLabel: 'Tipe 165/210',
    priceIdr: 3890000000,
    landAreaSqm: 165,
    buildingAreaSqm: 210,
    bedrooms: 4,
    bathrooms: 4,
    carports: 2,
    status: 'Terbatas',
    heroImage: IMG_UNIT_KIRANA,
    galleryImages: [IMG_UNIT_KIRANA, IMG_PANO_LIVING, IMG_PANO_BEDROOM, IMG_PANO_GARDEN],
    description:
      'Unit sudut eksklusif dengan atap kantilever beton ekspos, dua fasad terbuka menghadap taman boulevard, serta ruang tidur asisten terpisah dan teras taman belakang privat.',
    highlights: [
      'Posisi kavling hoek dengan dua sisi taman',
      'Lantai marmer travertin & parket kayu solid',
      'Kamar tidur lantai dasar ramah lansia',
      'Tersedia jalur EV charger pada carport',
    ],
    virtualTourRooms: buildStandardTourRooms('kirana'),
    featured: true,
  },
  {
    id: 'unit-senja-90',
    name: 'Senja Courtyard 90',
    cluster: 'Klaster Senja',
    typeLabel: 'Tipe 90/108',
    priceIdr: 1690000000,
    landAreaSqm: 90,
    buildingAreaSqm: 108,
    bedrooms: 3,
    bathrooms: 2,
    carports: 1,
    status: 'Tersedia',
    heroImage: IMG_UNIT_SENJA,
    galleryImages: [IMG_UNIT_SENJA, IMG_PANO_KITCHEN, IMG_PANO_BEDROOM, IMG_PANO_LIVING],
    description:
      'Hunian dua lantai efisien untuk pasangan muda dan profesional urban. Mengusung taman dalam (inner courtyard) yang mengalirkan udara segar ke ruang makan dan ruang kerja lantai atas.',
    highlights: [
      'Tata letak tanpa sekat (open-plan) fleksibel',
      'Akses jalan kaki 3 menit ke Clubhouse Paviliun',
      'Sanitary premium hemat air & kaca double-glazed',
      'Skema KPR DP ringan mulai 10%',
    ],
    virtualTourRooms: buildStandardTourRooms('senja'),
    featured: true,
  },
  {
    id: 'unit-bumi-140',
    name: 'Bumi Pavilion 140',
    cluster: 'Klaster Arsa',
    typeLabel: 'Tipe 140/175',
    priceIdr: 3120000000,
    landAreaSqm: 140,
    buildingAreaSqm: 175,
    bedrooms: 4,
    bathrooms: 3,
    carports: 2,
    status: 'Terjual',
    heroImage: IMG_HERO,
    galleryImages: [IMG_HERO, IMG_PANO_GARDEN, IMG_PANO_LIVING, IMG_PANO_KITCHEN],
    description:
      'Seri flagship Klaster Arsa tahap pertama yang berbatasan langsung dengan taman botani kawasan dan dilengkapi paviliun teras belakang berkolam refleksi.',
    highlights: [
      'Tahap I 100% terjual & serah terima tepat waktu',
      'Menghadap langsung koridor hijau timur',
      'Pintu lipat aluminium kedap suara',
      'Sistem resapan biopori & tangki air hujan',
    ],
    virtualTourRooms: buildStandardTourRooms('bumi'),
    featured: false,
  },
];

export const DEFAULT_GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-1',
    title: 'Koridor Utama & Kolam Refleksi',
    category: 'Eksterior',
    imageUrl: IMG_HERO,
    caption: 'Suasana senja di gerbang klaster dengan dinding batu kapur dan kisi kayu jati.',
    unitRefId: 'unit-arsa-120',
    order: 1,
  },
  {
    id: 'gal-2',
    title: 'Ruang Keluarga Bukaan Penuh',
    category: 'Interior',
    imageUrl: IMG_PANO_LIVING,
    caption: 'Ruang tamu tanpa kolom penghalang yang menyatu langsung dengan taman tropis.',
    unitRefId: 'unit-arsa-120',
    order: 2,
  },
  {
    id: 'gal-3',
    title: 'Paviliun Clubhouse & Kolam Renang',
    category: 'Fasilitas',
    imageUrl: IMG_CLUBHOUSE,
    caption: 'Area komunal warga berkonstruksi kayu solid dan kolam refleksi sepanjang 25 meter.',
    order: 3,
  },
  {
    id: 'gal-4',
    title: 'Fasad Sudut Kirana Corner',
    category: 'Eksterior',
    imageUrl: IMG_UNIT_KIRANA,
    caption: 'Kantilever beton arsitektural dengan bingkai aluminium berwarna perunggu.',
    unitRefId: 'unit-kirana-165',
    order: 4,
  },
  {
    id: 'gal-5',
    title: 'Dapur Marmer & Ruang Makan',
    category: 'Interior',
    imageUrl: IMG_PANO_KITCHEN,
    caption: 'Meja pulau marmer alam dan kabinet walnut yang menerima cahaya pagi langsung.',
    unitRefId: 'unit-senja-90',
    order: 5,
  },
  {
    id: 'gal-6',
    title: 'Kamar Tidur Utama & Balkon',
    category: 'Interior',
    imageUrl: IMG_PANO_BEDROOM,
    caption: 'Ketenangan ruang istirahat dengan lantai kayu hangat menghadap tajuk pepohonan.',
    unitRefId: 'unit-kirana-165',
    order: 6,
  },
  {
    id: 'gal-7',
    title: 'Teras Pergola & Plunge Pool',
    category: 'Eksterior',
    imageUrl: IMG_PANO_GARDEN,
    caption: 'Area santai keluarga di halaman belakang dengan pergola kayu dan batu alam.',
    unitRefId: 'unit-arsa-120',
    order: 7,
  },
  {
    id: 'gal-8',
    title: 'Penyelesaian Jalan Boulevard Tahap II',
    category: 'Progres',
    imageUrl: IMG_UNIT_SENJA,
    caption: 'Pemasangan utilitas bawah tanah dan penanaman vegetasi peneduh di Klaster Senja.',
    unitRefId: 'unit-senja-90',
    order: 8,
  },
];

export const DEFAULT_ARTICLES: Article[] = [
  {
    id: 'art-progres-clubhouse',
    title: 'Peresmian Paviliun Clubhouse & Koridor Hijau Tahap II Kemala Nawasena Residence',
    category: 'Pembaruan Proyek',
    excerpt:
      'Fasilitas komunitas seluas 1.800 m² beserta jalur lari teduh dan kolam refleksi kini resmi dibuka untuk penghuni Klaster Arsa dan Kirana di Sidomukti, Salatiga.',
    content:
      'Pada kuartal keempat tahun ini, Kemala Nawasena Residence menuntaskan pembangunan Paviliun Clubhouse sebagai jantung interaksi sosial kawasan di koridor sejuk Jl. Lingkar Selatan, Salatiga. Mengusung struktur atap kayu bengkirai terbuka tanpa dinding pembatas masif, paviliun ini memaksimalkan hembusan angin pegunungan kaki Merbabu sehingga nyaman digunakan sepanjang hari.\n\nSelain ruang kerja bersama (co-working lounge) berkapasitas 30 orang dan kolam renang keluarga sepanjang 25 meter, proyek Tahap II juga merampungkan penanaman lebih dari 420 pohon peneduh endemik di sepanjang jalur pedestrian bebas kendaraan.\n\nSeluruh jaringan listrik, serat optik, dan drainase tertutup telah teruji melewati musim hujan dengan sistem sumur resapan komunal yang terintegrasi di setiap blok klaster.',
    coverImage: IMG_CLUBHOUSE,
    authorName: 'Tim Arsitektur Kemala Nawasena',
    readTimeMinutes: 4,
    published: true,
  },
  {
    id: 'art-ventilasi-silang',
    title: 'Mengapa Ventilasi Silang dan Kisi Jati Menekan Biaya Listrik Rumah Hingga 32%',
    category: 'Edukasi Properti',
    excerpt:
      'Memahami cara orientasi bangunan tropis, tinggi plafon 3,6 meter, dan shading alami bekerja menjaga suhu dalam ruang tetap sejuk.',
    content:
      'Banyak rumah modern mengadopsi fasad kaca penuh tanpa memperhitungkan lintasan matahari khatulistiwa maupun kelembapan dataran tinggi. Akibatnya, ruangan menjadi pengap pada siang hari dan boros energi.\n\nDi Kemala Nawasena Residence Salatiga, setiap denah unit disusun berdasarkan prinsip ventilasi silang (cross-ventilation). Jendela bukaan di sisi depan disejajarkan dengan pintu geser menuju taman belakang, mengalirkan udara pegunungan Salatiga yang sejuk secara alami ke seluruh ruang.\n\nPenambahan kisi-kisi kayu jati pada fasad barat memotong hingga 65% radiasi panas langsung sebelum menyentuh kaca jendela, sementara tinggi plafon 3,6 meter menjaga sirkulasi udara tetap segar sepanjang hari.',
    coverImage: IMG_UNIT_ARSA,
    authorName: 'Ar. Dimas Pranoto, IAI',
    readTimeMinutes: 5,
    published: true,
  },
  {
    id: 'art-panduan-kpr-legalitas',
    title: 'Daftar Periksa Legalitas SHM, PBG, dan Strategi Memilih Tenor KPR Pertama',
    category: 'Tips KPR & Legalitas',
    excerpt:
      'Panduan ringkas bagi pembeli rumah pertama untuk memverifikasi kelengkapan sertifikat pecahan per kavling sebelum menandatangani akad.',
    content:
      'Membeli hunian adalah komitmen finansial jangka panjang yang memerlukan ketelitian pada aspek legalitas sejak awal. Pastikan pengembang telah memecah Sertifikat Hak Milik (SHM) per kavling serta mengantongi Persetujuan Bangunan Gedung (PBG) sesuai gambar teknis final.\n\nDari sisi pembiayaan, gunakan aturan praktis bahwa total cicilan bulanan idealnya tidak melebihi 30% penghasilan bersih rumah tangga. Manfaatkan fitur simulasi KPR pada halaman unit untuk membandingkan uang muka 15% hingga 25% terhadap tenor 10 hingga 20 tahun.\n\nKemala Nawasena Residence bekerja sama dengan enam bank nasional utama untuk menyediakan suku bunga tetap (fixed rate) kompetitif selama 3 hingga 5 tahun pertama beserta pendampingan proses notaris secara transparan di wilayah Salatiga dan Jawa Tengah.',
    coverImage: IMG_PANO_LIVING,
    authorName: 'Divisi Legal & KPR',
    readTimeMinutes: 6,
    published: true,
  },
  {
    id: 'art-progres-senja-courtyard',
    title: 'Kemajuan Konstruksi Klaster Senja: Pengecoran Atap dan Uji Kualitas Air Tanah',
    category: 'Pembaruan Proyek',
    excerpt:
      'Laporan berkala bulan ini mencatat penyelesaian 78% struktur bangunan Klaster Senja sesuai jadwal serah terima kuartal kedua mendatang.',
    content:
      'Memasuki minggu terakhir bulan ini, progres fisik Klaster Senja telah mencapai 78% secara keseluruhan. Seluruh pekerjaan struktur beton bertulang pada Blok A hingga Blok D telah selesai dan melewati uji kuat tekan laboratorium independen.\n\nPekerjaan saat ini berfokus pada pemasangan kusen aluminium berpelapis powder-coating tahan korosi, pelapisan kedap air (waterproofing) pada balkon serta kamar mandi lantai dua, serta penyambungan instalasi pipa air bersih terpusat.\n\nCalon pemilik unit dapat menjadwalkan kunjungan lapangan bersama tim pengawas proyek setiap akhir pekan untuk melihat langsung kualitas pengerjaan di lokasi.',
    coverImage: IMG_UNIT_SENJA,
    authorName: 'Manajemen Konstruksi',
    readTimeMinutes: 3,
    published: true,
  },
];

export const DEFAULT_MAP_POINTS: MapPoint[] = [
  {
    id: 'mp-main-estate',
    name: 'Kemala Nawasena Residence',
    category: 'Klaster',
    mapLayer: 'regional',
    xPercent: 50,
    yPercent: 52,
    distanceLabel: '0 km',
    travelMinutes: 0,
    description:
      'Lokasi utama galeri pemasaran dan kawasan hunian terpadu Kemala Nawasena Residence di Sidomukti, Salatiga.',
  },
  {
    id: 'mp-tol-outer',
    name: 'Gerbang Tol Salatiga (Tingkir)',
    category: 'Transportasi',
    mapLayer: 'regional',
    xPercent: 26,
    yPercent: 28,
    distanceLabel: '4,2 km',
    travelMinutes: 8,
    description:
      'Akses langsung Tol Trans-Jawa ruas Semarang–Salatiga–Solo untuk mobilitas antarkota yang efisien.',
  },
  {
    id: 'mp-stasiun-terpadu',
    name: 'Terminal Tingkir & Trans Jateng',
    category: 'Transportasi',
    mapLayer: 'regional',
    xPercent: 72,
    yPercent: 24,
    distanceLabel: '4,8 km',
    travelMinutes: 10,
    description:
      'Simpul transportasi antarwilayah Salatiga dan koridor bus Trans Jateng menuju Solo maupun Semarang.',
  },
  {
    id: 'mp-rs-mitra',
    name: 'RSUD Kota Salatiga & RS Puri Asih',
    category: 'Kesehatan',
    mapLayer: 'regional',
    xPercent: 22,
    yPercent: 68,
    distanceLabel: '2,9 km',
    travelMinutes: 7,
    description:
      'Pusat layanan kesehatan rujukan dan instalasi gawat darurat 24 jam di jantung Kota Salatiga.',
  },
  {
    id: 'mp-sekolah-nusantara',
    name: 'Kampus UKSW & Sekolah Terpadu',
    category: 'Pendidikan',
    mapLayer: 'regional',
    xPercent: 76,
    yPercent: 64,
    distanceLabel: '3,4 km',
    travelMinutes: 9,
    description:
      'Lingkungan akademik ternama Universitas Kristen Satya Wacana serta sekolah unggulan jenjang TK–SMA.',
  },
  {
    id: 'mp-komersial-hub',
    name: 'Alun-Alun Pancasila & Tamansari',
    category: 'Komersial',
    mapLayer: 'regional',
    xPercent: 48,
    yPercent: 82,
    distanceLabel: '3,6 km',
    travelMinutes: 9,
    description:
      'Pusat kota Salatiga dengan ruang publik, pusat perbelanjaan, kuliner lokal, dan layanan perbankan lengkap.',
  },
  {
    id: 'mp-cluster-arsa',
    name: 'Klaster Arsa (Tipe 120 & 140)',
    category: 'Klaster',
    mapLayer: 'masterplan',
    xPercent: 32,
    yPercent: 42,
    distanceLabel: 'Blok A1–A18',
    travelMinutes: 1,
    description: 'Klaster utama berdekatan dengan taman botani dan boulevard selebar 12 meter.',
  },
  {
    id: 'mp-cluster-kirana',
    name: 'Klaster Kirana (Tipe 165 Corner)',
    category: 'Klaster',
    mapLayer: 'masterplan',
    xPercent: 68,
    yPercent: 36,
    distanceLabel: 'Blok K1–K12',
    travelMinutes: 2,
    description: 'Zona kavling hoek terbesar dengan privasi gerbang ganda dan jalur hijau pribadi.',
  },
  {
    id: 'mp-cluster-senja',
    name: 'Klaster Senja (Tipe 90 Courtyard)',
    category: 'Klaster',
    mapLayer: 'masterplan',
    xPercent: 35,
    yPercent: 72,
    distanceLabel: 'Blok S1–S24',
    travelMinutes: 2,
    description: 'Klaster hunian modern efisien dengan inner courtyard dan akses cepat ke clubhouse.',
  },
  {
    id: 'mp-clubhouse-site',
    name: 'Paviliun Clubhouse & Taman Refleksi',
    category: 'Komersial',
    mapLayer: 'masterplan',
    xPercent: 54,
    yPercent: 54,
    distanceLabel: 'Jantung Kawasan',
    travelMinutes: 1,
    description: 'Pusat kebugaran, kolam renang 25m, ruang kerja bersama, dan taman bermain anak.',
  },
];

export const DEFAULT_FAQS: FaqItem[] = [
  {
    id: 'faq-kpr-simulasi',
    category: 'Simulasi KPR',
    question: 'Bagaimana cara menghitung simulasi cicilan KPR dan berapa minimal uang muka (DP)?',
    answer:
      'Anda dapat langsung menghitung estimasi angsuran bulanan melalui kalkulator KPR interaktif di setiap kartu detail unit pada katalog hunian kami. Uang muka (DP) tersedia mulai dari 10% hingga 30% dengan pilihan tenor 10, 15, dan 20 tahun, serta opsi bunga tetap (fixed rate) kompetitif 3–5 tahun pertama dari 6 bank rekanan utama.',
    ctaType: 'kpr',
    ctaLabel: 'Buka Katalog & Simulasi KPR',
    order: 1,
    published: true,
  },
  {
    id: 'faq-kpr-dokumen',
    category: 'Simulasi KPR',
    question: 'Dokumen apa saja yang perlu disiapkan untuk pengajuan KPR bersama bank rekanan?',
    answer:
      'Untuk karyawan, siapkan KTP, KK, NPWP, slip gaji 3 bulan terakhir, rekening koran 3 bulan, dan surat keterangan bekerja. Untuk wiraswasta atau profesional, lampirkan akta usaha/NIB, SPT tahunan, serta mutasi rekening 6 bulan terakhir. Tim Legal & KPR kami mendampingi seluruh pemberkasan hingga jadwal akad kredit.',
    ctaType: 'kontak',
    ctaLabel: 'Konsultasi Skema KPR',
    order: 2,
    published: true,
  },
  {
    id: 'faq-kpr-legalitas',
    category: 'Simulasi KPR',
    question: 'Apakah sertifikat SHM dan PBG sudah pecah per kavling untuk syarat akad KPR?',
    answer:
      'Ya. Seluruh unit pada Klaster Arsa, Kirana, dan Senja telah mengantongi Sertifikat Hak Milik (SHM) yang terpecah per kavling serta Persetujuan Bangunan Gedung (PBG) sesuai gambar teknis final, sehingga proses verifikasi agunan bank berjalan cepat dan transparan.',
    ctaType: 'none',
    order: 3,
    published: true,
  },
  {
    id: 'faq-booking-nominal',
    category: 'Booking Fee',
    question: 'Berapa nominal Booking Fee untuk mengunci pilihan unit dan apakah mengurangi harga jual?',
    answer:
      'Booking Fee resmi untuk mengunci nomor kavling pilihan adalah Rp 15.000.000 (lima belas juta rupiah) yang dibayarkan ke rekening resmi Kemala Nawasena Residence. Nilai Booking Fee tersebut otomatis menjadi bagian pengurang uang muka (DP) pertama dan tidak ada biaya administrasi tersembunyi.',
    ctaType: 'kontak',
    ctaLabel: 'Tanyakan Ketersediaan Kavling',
    order: 4,
    published: true,
  },
  {
    id: 'faq-booking-refund',
    category: 'Booking Fee',
    question: 'Bagaimana kebijakan pengembalian Booking Fee apabila pengajuan KPR ditolak bank?',
    answer:
      'Kami menerapkan kebijakan perlindungan pembeli yang jelas: apabila pengajuan KPR tidak disetujui oleh minimal dua bank rekanan dengan melampirkan surat penolakan resmi, Booking Fee akan dikembalikan sebesar 100% tanpa potongan dalam waktu maksimal 14 hari kerja.',
    ctaType: 'none',
    order: 5,
    published: true,
  },
  {
    id: 'faq-booking-tahapan',
    category: 'Booking Fee',
    question: 'Berapa jeda waktu dari pembayaran Booking Fee menuju pembayaran DP dan akad PPJB?',
    answer:
      'Setelah Booking Fee diterima, Anda memiliki masa jeda 14 hari kalender untuk melengkapi berkas KPR atau penandatanganan Perjanjian Pengikatan Jual Beli (PPJB) serta pelunasan DP tahap pertama. Untuk pembayaran tunai bertahap, tersedia skema cicilan langsung ke pengembang hingga 24 bulan tanpa bunga.',
    ctaType: 'none',
    order: 6,
    published: true,
  },
  {
    id: 'faq-visit-jadwal',
    category: 'Kunjungan Lokasi',
    question: 'Kapan jam operasional Galeri Pemasaran dan apakah bisa berkunjung di akhir pekan?',
    answer:
      'Galeri Pemasaran dan rumah contoh Kemala Nawasena Residence di Jl. Lingkar Selatan KM 4,5, Sidomukti, Salatiga buka setiap hari termasuk Sabtu, Minggu, dan hari libur nasional pukul 09.00 – 17.30 WIB. Untuk kenyamanan konsultasi privat bersama arsitek atau konsultan KPR, kami menyarankan melakukan reservasi jadwal terlebih dahulu.',
    ctaType: 'kontak',
    ctaLabel: 'Jadwalkan Kunjungan Sekarang',
    order: 7,
    published: true,
  },
  {
    id: 'faq-visit-virtual',
    category: 'Kunjungan Lokasi',
    question: 'Dapatkah saya meninjau tata ruang rumah contoh sebelum datang langsung ke lokasi?',
    answer:
      'Tentu. Setiap tipe unit dilengkapi fitur Tur Virtual 360° interaktif multi-ruangan yang memungkinkan Anda memeriksa proporsi ruang tamu, dapur, kamar tidur utama, dan teras taman dari perangkat Anda sebelum menjadwalkan survei lapangan.',
    ctaType: 'tour360',
    ctaLabel: 'Coba Tur Virtual 360°',
    order: 8,
    published: true,
  },
];

