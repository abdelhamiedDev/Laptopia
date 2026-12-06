/* =====================================================================
   Laptopia - Sample catalog (categories + 60 products + photos).

   Safe to re-run at any time: it never deletes anything (orders point to
   products, so deleting would break them). Instead it uses MERGE, which
   means "UPDATE the row if it exists, INSERT it if it doesn't":
     - categories are matched by name
     - products are matched by SKU (and their price/stock are reset)
   Staff accounts:            cd backend && npm run seed:staff
   Demo customers + orders:   cd backend && npm run seed:demo
   ===================================================================== */
USE ecommerce_store;
GO
SET QUOTED_IDENTIFIER ON;   -- required because the tables have filtered indexes
SET NOCOUNT ON;

MERGE catalog.category AS target
USING (VALUES
 (N'Laptops',          N'New laptops for study, work and gaming',                 'ACTIVE'),
 (N'Memory (RAM)',     N'DDR4 and DDR5 laptop memory modules (SO-DIMM)',          'ACTIVE'),
 (N'Storage',          N'Internal NVMe / SATA SSDs and portable drives',           'ACTIVE'),
 (N'Batteries',        N'Replacement laptop batteries',                           'ACTIVE'),
 (N'Chargers',         N'Original and compatible laptop chargers',                'ACTIVE'),
 (N'Screens',          N'Replacement laptop display panels',                      'ACTIVE'),
 (N'Keyboards',        N'Replacement laptop keyboards',                           'ACTIVE'),
 -- Accessories
 (N'Bags & Sleeves',   N'Laptop backpacks, bags and protective sleeves',          'ACTIVE'),
 (N'Mice',             N'Wireless, Bluetooth and gaming mice',                    'ACTIVE'),
 (N'Cooling Pads',     N'Laptop coolers that keep temperatures down',             'ACTIVE'),
 (N'Hubs & Docks',     N'USB-C hubs, adapters and docking stations',              'ACTIVE'),
 (N'Headsets',         N'Headphones and headsets for calls, study and gaming',    'ACTIVE'),
 (N'Laptop Stands',    N'Stands and trays for better posture and airflow',        'ACTIVE'),
 (N'Webcams',          N'Webcams for online classes, meetings and streaming',     'ACTIVE'),
 (N'Docking Stations', N'Merged into "Hubs & Docks"',                             'INACTIVE')  -- proves inactive categories are hidden
) AS source (name, description, status)
ON target.name = source.name
WHEN MATCHED THEN UPDATE SET description = source.description, status = source.status
WHEN NOT MATCHED THEN INSERT (name, description, status) VALUES (source.name, source.description, source.status);

/* The products. In a description, " // " becomes a line break
   (the product page shows line breaks), so specs appear as a list. */
IF OBJECT_ID('tempdb..#p') IS NOT NULL DROP TABLE #p;
CREATE TABLE #p (category_name NVARCHAR(100), name NVARCHAR(150), brand NVARCHAR(100), description NVARCHAR(MAX),
                 price DECIMAL(10,2), sku VARCHAR(50), stock_qty INT, active BIT);
INSERT INTO #p VALUES
 -- ---------------------------------------------------------------- Laptops
 (N'Laptops', N'Dell Inspiron 15 3520 - Core i5 12th Gen, 8GB, 512GB SSD', N'Dell',
  N'A reliable everyday laptop for university and office work, with a large 120Hz screen and a full-size keyboard with number pad. // • Display: 15.6" FHD (1920x1080) 120Hz, anti-glare // • Processor: Intel Core i5-1235U (10 cores, up to 4.4GHz) // • Memory: 8GB DDR4 (2 slots, upgradeable to 16GB) // • Storage: 512GB NVMe SSD // • Ports: USB-C, 2x USB-A, HDMI, SD card reader // • Windows 11 Home, 1 year Dell warranty', 27999.00, 'LAP-DELL-3520-I5', 8, 1),
 (N'Laptops', N'HP Victus 15 - Ryzen 5, RTX 3050, 16GB, 512GB SSD', N'HP',
  N'Entry-level gaming laptop that also handles video editing and engineering software. // • Display: 15.6" FHD 144Hz IPS // • Processor: AMD Ryzen 5 7535HS (6 cores) // • Graphics: NVIDIA GeForce RTX 3050 4GB // • Memory: 16GB DDR5 4800MHz // • Storage: 512GB NVMe SSD // • Backlit keyboard, Wi-Fi 6, Windows 11', 42500.00, 'LAP-HP-VICTUS15-R5', 5, 1),
 (N'Laptops', N'Lenovo IdeaPad Slim 3 - Core i3, 8GB, 256GB SSD', N'Lenovo',
  N'Light and affordable laptop for browsing, online classes and Office. // • Display: 15.6" FHD IPS // • Processor: Intel Core i3-1215U // • Memory: 8GB DDR4 // • Storage: 256GB NVMe SSD (free M.2 slot) // • Weight: 1.6 kg, privacy shutter on the webcam // • Windows 11 Home', 19750.00, 'LAP-LEN-IPS3-I3', 12, 1),
 (N'Laptops', N'ASUS TUF Gaming F15 - Core i7, RTX 4060, 16GB, 1TB SSD', N'ASUS',
  N'Military-grade (MIL-STD-810H) gaming laptop with strong cooling for long sessions. // • Display: 15.6" FHD 144Hz, Adaptive-Sync // • Processor: Intel Core i7-12700H (14 cores) // • Graphics: NVIDIA GeForce RTX 4060 8GB // • Memory: 16GB DDR4 3200MHz (up to 32GB) // • Storage: 1TB NVMe SSD // • RGB backlit keyboard, Wi-Fi 6', 58900.00, 'LAP-ASUS-TUFF15-I7', 3, 1),
 (N'Laptops', N'Apple MacBook Air 13 M2 - 8GB, 256GB', N'Apple',
  N'Thin, silent (fanless) and all-day battery life. // • Display: 13.6" Liquid Retina, 500 nits // • Chip: Apple M2 (8-core CPU, 8-core GPU) // • Memory: 8GB unified memory // • Storage: 256GB SSD // • MagSafe charging, 2x Thunderbolt, 1080p camera // • Up to 18 hours battery', 49999.00, 'LAP-APL-MBA13-M2', 0, 1),
 (N'Laptops', N'Toshiba Satellite C55 (discontinued)', N'Toshiba',
  N'Old model, kept for order history only.', 9000.00, 'LAP-TOS-C55-OLD', 1, 0),  -- inactive: proves FR-08
 (N'Laptops', N'Dell XPS 13 9340 - Core Ultra 7, 16GB, 512GB SSD', N'Dell',
  N'Premium ultrabook in machined aluminium with an edge-to-edge keyboard and a very bright screen. // • Display: 13.4" FHD+ (1920x1200) InfinityEdge, 500 nits // • Processor: Intel Core Ultra 7 155H with AI NPU // • Memory: 16GB LPDDR5x 7467MHz // • Storage: 512GB NVMe SSD // • 2x Thunderbolt 4, Wi-Fi 7 // • Weight: 1.19 kg', 79999.00, 'LAP-DELL-XPS13-I7', 4, 1),
 (N'Laptops', N'Dell Latitude 5440 - Core i5 13th Gen, 16GB, 512GB SSD', N'Dell',
  N'Business laptop built for reliability, security and easy repair. // • Display: 14" FHD IPS anti-glare // • Processor: Intel Core i5-1345U vPro // • Memory: 16GB DDR4 (2 slots) // • Storage: 512GB NVMe SSD // • Fingerprint reader, IR camera, smart card option // • Windows 11 Pro, 3 years Dell ProSupport', 46500.00, 'LAP-DELL-LAT5440-I5', 6, 1),
 (N'Laptops', N'HP Pavilion 15 - Core i5 13th Gen, 16GB, 512GB SSD', N'HP',
  N'All-round laptop with a metal top cover, B&O speakers and fast charging. // • Display: 15.6" FHD IPS micro-edge // • Processor: Intel Core i5-1335U // • Memory: 16GB DDR4 // • Storage: 512GB NVMe SSD // • HP Fast Charge (50% in 45 minutes) // • Windows 11 Home', 33999.00, 'LAP-HP-PAV15-I5', 9, 1),
 (N'Laptops', N'HP Spectre x360 14 - Core Ultra 7, 16GB, 1TB SSD, OLED', N'HP',
  N'Convertible 2-in-1 with a 360° hinge, OLED touch screen and pen included. // • Display: 14" 2.8K OLED 120Hz touch // • Processor: Intel Core Ultra 7 155H // • Memory: 16GB LPDDR5x // • Storage: 1TB NVMe SSD // • HP Rechargeable MPP2.0 Tilt Pen included // • 9MP camera with presence detection', 89999.00, 'LAP-HP-SPX360-14', 2, 1),
 (N'Laptops', N'Lenovo ThinkPad E14 Gen 5 - Core i5, 16GB, 512GB SSD', N'Lenovo',
  N'The famous ThinkPad keyboard and TrackPoint in an affordable business laptop. // • Display: 14" WUXGA (1920x1200) IPS // • Processor: Intel Core i5-1335U // • Memory: 16GB DDR4 (one slot free) // • Storage: 512GB NVMe SSD (second M.2 slot) // • Fingerprint reader in the power button // • Windows 11 Pro', 38900.00, 'LAP-LEN-TPE14-I5', 7, 1),
 (N'Laptops', N'Lenovo Legion 5 - Ryzen 7, RTX 4060, 16GB, 1TB SSD', N'Lenovo',
  N'Powerful gaming laptop with Legion Coldfront cooling and a fast, colour-accurate screen. // • Display: 16" WQXGA (2560x1600) 165Hz, 100% sRGB // • Processor: AMD Ryzen 7 7840HS // • Graphics: NVIDIA GeForce RTX 4060 8GB (140W) // • Memory: 16GB DDR5 5600MHz // • Storage: 1TB NVMe SSD // • 4-zone RGB keyboard', 64999.00, 'LAP-LEN-LEG5-R7', 4, 1),
 (N'Laptops', N'ASUS Vivobook 15 - Core i3 12th Gen, 8GB, 512GB SSD', N'ASUS',
  N'Best value for students: big screen, big SSD, light price. // • Display: 15.6" FHD anti-glare // • Processor: Intel Core i3-1215U // • Memory: 8GB DDR4 // • Storage: 512GB NVMe SSD // • Fingerprint sensor, ErgoSense keyboard // • Windows 11 Home', 21499.00, 'LAP-ASUS-VB15-I3', 15, 1),
 (N'Laptops', N'ASUS ROG Strix G16 - Core i9, RTX 4070, 32GB, 1TB SSD', N'ASUS',
  N'High-end gaming and creator laptop for the most demanding games and 3D work. // • Display: 16" QHD+ 240Hz, 100% DCI-P3 // • Processor: Intel Core i9-14900HX (24 cores) // • Graphics: NVIDIA GeForce RTX 4070 8GB // • Memory: 32GB DDR5 5600MHz // • Storage: 1TB PCIe 4.0 SSD // • Tri-fan cooling with liquid metal', 109999.00, 'LAP-ASUS-ROG16-I9', 2, 1),
 (N'Laptops', N'Acer Aspire 5 - Core i5 12th Gen, 8GB, 512GB SSD', N'Acer',
  N'Slim aluminium-cover laptop with plenty of ports for everyday work. // • Display: 15.6" FHD IPS // • Processor: Intel Core i5-1235U // • Memory: 8GB DDR4 (upgradeable to 32GB) // • Storage: 512GB NVMe SSD // • Ports: Thunderbolt 4, 3x USB-A, HDMI, Ethernet // • Windows 11 Home', 25999.00, 'LAP-ACER-ASP5-I5', 10, 1),
 (N'Laptops', N'Acer Nitro V 15 - Core i5, RTX 4050, 16GB, 512GB SSD', N'Acer',
  N'Affordable RTX 40-series gaming laptop with dual-fan cooling. // • Display: 15.6" FHD 144Hz IPS // • Processor: Intel Core i5-13420H // • Graphics: NVIDIA GeForce RTX 4050 6GB // • Memory: 16GB DDR5 // • Storage: 512GB NVMe SSD // • NitroSense software for fan and RGB control', 44999.00, 'LAP-ACER-NITV15-I5', 6, 1),
 (N'Laptops', N'MSI Thin GF63 - Core i5 12th Gen, RTX 2050, 8GB, 512GB SSD', N'MSI',
  N'Light gaming laptop (1.86 kg) with a red backlit keyboard. // • Display: 15.6" FHD 144Hz IPS-level // • Processor: Intel Core i5-12450H // • Graphics: NVIDIA GeForce RTX 2050 4GB // • Memory: 8GB DDR4 (up to 64GB) // • Storage: 512GB NVMe SSD // • Windows 11 Home', 32500.00, 'LAP-MSI-GF63-I5', 5, 1),
 (N'Laptops', N'Apple MacBook Pro 14 M3 - 8GB, 512GB', N'Apple',
  N'Pro laptop with a mini-LED XDR display and great battery life. // • Display: 14.2" Liquid Retina XDR, 120Hz ProMotion // • Chip: Apple M3 (8-core CPU, 10-core GPU) // • Memory: 8GB unified memory // • Storage: 512GB SSD // • HDMI, SDXC slot, MagSafe 3, 2x Thunderbolt // • Up to 22 hours battery', 84999.00, 'LAP-APL-MBP14-M3', 3, 1),

 -- ---------------------------------------------------------------- Memory (RAM)
 (N'Memory (RAM)', N'Kingston FURY Impact 8GB DDR4 3200MHz SO-DIMM', N'Kingston',
  N'Easy upgrade for a slow laptop: more programs and browser tabs at the same time. // • Capacity: 8GB (1x8GB) // • Type: DDR4 SO-DIMM, 260-pin // • Speed: 3200MHz, CL20 // • Voltage: 1.2V // • Plug and play (auto-overclock), lifetime warranty', 1350.00, 'RAM-KNG-8G-D4-3200', 40, 1),
 (N'Memory (RAM)', N'Crucial 16GB DDR5 4800MHz SO-DIMM', N'Crucial',
  N'DDR5 memory for newer Intel (12th gen and later) and AMD Ryzen 7000 laptops. // • Capacity: 16GB (1x16GB) // • Type: DDR5 SO-DIMM, 262-pin // • Speed: 4800MHz, CL40 // • Voltage: 1.1V, on-die ECC // • Lifetime warranty', 2900.00, 'RAM-CRU-16G-D5-4800', 25, 1),
 (N'Memory (RAM)', N'Kingston FURY Impact 16GB DDR4 3200MHz SO-DIMM', N'Kingston',
  N'The most popular laptop upgrade: go from 8GB to 24GB, or use two for 32GB. // • Capacity: 16GB (1x16GB) // • Type: DDR4 SO-DIMM, 260-pin // • Speed: 3200MHz, CL20 // • Voltage: 1.2V // • Lifetime warranty', 2450.00, 'RAM-KNG-16G-D4-3200', 30, 1),
 (N'Memory (RAM)', N'Crucial 8GB DDR4 3200MHz SO-DIMM', N'Crucial',
  N'Budget-friendly memory upgrade, compatible with most DDR4 laptops. // • Capacity: 8GB (1x8GB) // • Type: DDR4 SO-DIMM, 260-pin // • Speed: 3200MHz (works at 2666/2400 in older laptops) // • Voltage: 1.2V // • Lifetime warranty', 1150.00, 'RAM-CRU-8G-D4-3200', 45, 1),
 (N'Memory (RAM)', N'Samsung 16GB DDR5 5600MHz SO-DIMM', N'Samsung',
  N'Fast DDR5 module, the same type laptop makers install at the factory. // • Capacity: 16GB (1x16GB) // • Type: DDR5 SO-DIMM, 262-pin // • Speed: 5600MHz // • Voltage: 1.1V // • 3 years warranty', 3150.00, 'RAM-SAM-16G-D5-5600', 18, 1),
 (N'Memory (RAM)', N'Corsair Vengeance 32GB (2x16GB) DDR5 4800MHz SO-DIMM Kit', N'Corsair',
  N'Matched pair for dual-channel performance in gaming laptops. // • Capacity: 32GB (2x16GB) // • Type: DDR5 SO-DIMM, 262-pin // • Speed: 4800MHz, CL40 // • Voltage: 1.1V // • Limited lifetime warranty', 6400.00, 'RAM-COR-32G-D5-KIT', 8, 1),

 -- ---------------------------------------------------------------- Storage
 (N'Storage', N'Samsung 980 500GB NVMe M.2 SSD', N'Samsung',
  N'Fast NVMe drive that makes Windows start in seconds. // • Capacity: 500GB // • Interface: PCIe 3.0 x4 NVMe, M.2 2280 // • Read / write: up to 3100 / 2600 MB/s // • Endurance: 300 TBW // • 5 years warranty', 2650.00, 'SSD-SAM-980-500', 30, 1),
 (N'Storage', N'WD Blue SA510 1TB 2.5" SATA SSD', N'Western Digital',
  N'Replace an old hard disk (HDD) with an SSD and your laptop feels new. // • Capacity: 1TB // • Form factor: 2.5" 7mm, SATA III // • Read / write: up to 560 / 520 MB/s // • Endurance: 400 TBW // • 5 years warranty', 3400.00, 'SSD-WD-SA510-1T', 18, 1),
 (N'Storage', N'Kingston NV2 1TB NVMe M.2 SSD', N'Kingston',
  N'Great-value PCIe 4.0 SSD for upgrades and second drives. // • Capacity: 1TB // • Interface: PCIe 4.0 x4 NVMe, M.2 2280 // • Read / write: up to 3500 / 2100 MB/s // • Single-sided, fits thin laptops // • 3 years warranty', 3600.00, 'SSD-KNG-NV2-1T', 22, 1),
 (N'Storage', N'Sabrent Rocket 4 Plus 1TB NVMe Gen4 SSD', N'Sabrent',
  N'Very fast Gen4 SSD for gaming laptops and video editing. // • Capacity: 1TB // • Interface: PCIe 4.0 x4 NVMe, M.2 2280 // • Read / write: up to 7000 / 5300 MB/s // • Endurance: 700 TBW // • 5 years warranty (with registration)', 5900.00, 'SSD-SAB-RKT-1T', 7, 1),
 (N'Storage', N'SanDisk Extreme Portable SSD 1TB (USB-C)', N'SanDisk',
  N'Pocket-size external SSD for backups and carrying projects between devices. // • Capacity: 1TB // • Interface: USB 3.2 Gen 2, USB-C (USB-C and USB-A cables included) // • Read / write: up to 1050 / 1000 MB/s // • IP65 water and dust resistant, 3 m drop protection // • 5 years warranty', 6200.00, 'SSD-SDK-EXT-1T', 11, 1),

 -- ---------------------------------------------------------------- Batteries
 (N'Batteries', N'Dell 3-Cell 41Wh Battery (Inspiron 15 3000 series)', N'Dell',
  N'Original internal battery. Check the model number (WDX0R) on your old battery before ordering. // • Capacity: 41Wh, 3 cells, 11.4V // • Compatible: Inspiron 15 3510 / 3511 / 3520, Vostro 3510 // • Chemistry: Lithium-ion // • 6 months warranty', 1850.00, 'BAT-DELL-WDX0R', 10, 1),
 (N'Batteries', N'HP HT03XL Battery (HP 250 G7 / 15-da series)', N'HP',
  N'Compatible replacement battery with protection against over-charge and short circuit. // • Capacity: 41.9Wh, 3 cells, 11.55V // • Compatible: HP 250 G7, 255 G7, 15-da, 15-db, 14-cf // • Chemistry: Lithium-ion polymer // • 6 months warranty', 1450.00, 'BAT-HP-HT03XL', 14, 1),
 (N'Batteries', N'Lenovo L20M3PF0 Battery (IdeaPad 3 / IdeaPad 5)', N'Lenovo',
  N'Original Lenovo internal battery. // • Capacity: 45Wh, 3 cells, 11.52V // • Compatible: IdeaPad 3 15ITL6 / 15ALC6, IdeaPad 5 14ITL05 // • Part numbers: L20M3PF0, L20C3PF0 // • 6 months warranty', 1950.00, 'BAT-LEN-L20M3PF0', 6, 1),
 (N'Batteries', N'ASUS B31N1726 Battery (TUF FX504 / FX505)', N'ASUS',
  N'Replacement battery for ASUS TUF gaming laptops. // • Capacity: 48Wh, 3 cells, 11.4V // • Compatible: TUF FX504, FX505, FX80, FX86 // • Chemistry: Lithium-ion polymer // • 6 months warranty', 2100.00, 'BAT-ASUS-B31N1726', 3, 1),

 -- ---------------------------------------------------------------- Chargers
 (N'Chargers', N'Lenovo 65W USB-C Charger', N'Lenovo',
  N'Original USB-C power adapter. Also charges most USB-C laptops and phones (USB Power Delivery). // • Output: 65W (20V 3.25A), USB-C PD // • Input: 100-240V // • Cable length: 1.8 m // • 1 year warranty', 1200.00, 'CHG-LEN-65W-USBC', 22, 1),
 (N'Chargers', N'Dell 65W Round-Pin Charger (4.5mm)', N'Dell',
  N'Original Dell adapter with the thin 4.5mm blue-tip connector. // • Output: 65W (19.5V 3.34A) // • Connector: 4.5 x 3.0 mm // • Compatible: Inspiron, Vostro and Latitude 3000 series // • Power cable included, 1 year warranty', 950.00, 'CHG-DELL-65W-45', 2, 1),
 (N'Chargers', N'HP 65W Smart AC Adapter (4.5mm blue tip)', N'HP',
  N'Original HP smart adapter for most HP 250, Pavilion and ProBook laptops. // • Output: 65W (19.5V 3.33A) // • Connector: 4.5 x 3.0 mm blue tip // • Compatible: HP 250 / 255 G6-G9, Pavilion 14/15 // • 1 year warranty', 890.00, 'CHG-HP-65W-45', 16, 1),
 (N'Chargers', N'Baseus 70W GaN Universal Travel Charger', N'Baseus',
  N'One small charger for laptop, phone and tablet, with plugs for most countries. // • Total output: 70W (GaN technology, runs cool) // • Ports: 2x USB-C + 1x USB-A // • Built-in EU / UK / US / AU plugs // • Charges a 13-14" laptop at full speed', 1550.00, 'CHG-BAS-70W-GAN', 12, 1),
 (N'Chargers', N'Apple 70W USB-C Power Adapter', N'Apple',
  N'Original Apple adapter for MacBook Air and MacBook Pro 14. // • Output: 70W USB-C (fast charge 50% in 30 minutes on MacBook Pro 14) // • Cable: not included (use USB-C or MagSafe 3 cable) // • 1 year Apple warranty', 2750.00, 'CHG-APL-70W-USBC', 9, 1),

 -- ---------------------------------------------------------------- Screens
 (N'Screens', N'15.6" FHD IPS 30-pin Laptop Screen', NULL,
  N'Generic replacement panel for most 15.6" laptops. Send us your laptop model if you are not sure. // • Size: 15.6", slim (no brackets) // • Resolution: 1920x1080, IPS, matte // • Connector: 30-pin eDP (bottom right) // • Refresh rate: 60Hz // • 3 months warranty (dead pixels covered)', 3200.00, 'SCR-GEN-156-FHD-30', 6, 1),
 (N'Screens', N'14" FHD IPS 30-pin Laptop Screen', NULL,
  N'Generic replacement panel for most 14" laptops. // • Size: 14", slim (no brackets) // • Resolution: 1920x1080, IPS, matte // • Connector: 30-pin eDP // • Refresh rate: 60Hz // • 3 months warranty (dead pixels covered)', 2950.00, 'SCR-GEN-140-FHD-30', 5, 1),

 -- ---------------------------------------------------------------- Keyboards
 (N'Keyboards', N'HP 250 G7 Replacement Keyboard (English/Arabic)', N'HP',
  N'Black keyboard with printed Arabic layout. // • Compatible: HP 250 G7, 255 G7, 15-da, 15-db // • Layout: English / Arabic, without frame // • Installation needs opening the laptop: we can install it in our service center // • 3 months warranty', 750.00, 'KBD-HP-250G7-AR', 9, 1),
 (N'Keyboards', N'Lenovo IdeaPad 3 15 Replacement Keyboard (English/Arabic)', N'Lenovo',
  N'Replacement keyboard with Arabic layout and number pad. // • Compatible: IdeaPad 3 15IIL05 / 15ADA05 / 15ITL6 // • Layout: English / Arabic, not backlit // • 3 months warranty', 820.00, 'KBD-LEN-IP3-15-AR', 7, 1),

 -- ---------------------------------------------------------------- Bags & Sleeves
 (N'Bags & Sleeves', N'Lenovo 15.6" Laptop Backpack B210', N'Lenovo',
  N'Everyday backpack with a padded laptop compartment and space for books. // • Fits laptops up to 15.6" // • Water-repellent polyester // • Front pocket for charger, mouse and cables // • Padded shoulder straps, side water-bottle pocket', 850.00, 'ACC-BAG-LEN-B210', 20, 1),
 (N'Bags & Sleeves', N'14" Felt Laptop Sleeve', NULL,
  N'Slim shock-absorbing sleeve to carry your laptop inside a bigger bag. // • Fits 13-14" laptops (including MacBook Air/Pro 13-14) // • Thick felt, soft inner lining // • Outer pocket for charger and phone', 320.00, 'ACC-SLV-NEO-14', 35, 1),
 (N'Bags & Sleeves', N'Targus 15.6" Classic Topload Laptop Bag', N'Targus',
  N'Professional shoulder bag for work and meetings. // • Fits laptops up to 15.6" // • Padded laptop compartment, file section, organiser pockets // • Removable shoulder strap and trolley strap // • Limited lifetime warranty', 1100.00, 'ACC-BAG-TGT-MSG', 12, 1),
 (N'Bags & Sleeves', N'HP Prelude 15.6" Laptop Backpack', N'HP',
  N'Light backpack with a dedicated laptop pocket that opens flat. // • Fits laptops up to 15.6" // • Water-resistant fabric // • Hidden pocket for passport and wallet // • Luggage strap for travel', 980.00, 'ACC-BAG-HP-PRL', 14, 1),

 -- ---------------------------------------------------------------- Mice
 (N'Mice', N'Logitech M185 Wireless Mouse', N'Logitech',
  N'Simple, reliable wireless mouse that works with any laptop. // • Connection: 2.4GHz USB nano receiver (stores inside the mouse) // • Battery: up to 12 months (1x AA included) // • Range: 10 m // • Ambidextrous design, 3 years warranty', 450.00, 'ACC-MOU-LOG-M185', 50, 1),
 (N'Mice', N'Razer DeathAdder Essential Gaming Mouse', N'Razer',
  N'Ergonomic gaming mouse with a proven shape used by millions of players. // • Sensor: 6400 DPI optical // • Buttons: 5 programmable (Razer Synapse) // • Switches: mechanical, 10 million clicks // • Cable: 1.8 m rubber // • Right-handed design', 1100.00, 'ACC-MOU-RZR-DAE', 12, 1),
 (N'Mice', N'Logitech MX Master 3S Wireless Mouse', N'Logitech',
  N'Advanced productivity mouse with quiet clicks and a super-fast scroll wheel. // • Sensor: 8000 DPI, works on glass // • Connection: Bluetooth or Logi Bolt receiver, up to 3 devices // • Battery: rechargeable USB-C, up to 70 days // • MagSpeed electromagnetic scroll wheel // • Customizable buttons with Logi Options+', 4300.00, 'ACC-MOU-LOG-MX3S', 6, 1),
 (N'Mice', N'Logitech Pebble M350 Silent Wireless Mouse', N'Logitech',
  N'Slim, silent mouse that fits in any laptop bag. // • Connection: Bluetooth or USB receiver // • Silent clicks (90% less noise) // • Battery: up to 18 months (1x AA) // • Weight: 100 g', 690.00, 'ACC-MOU-LOG-PEB', 28, 1),

 -- ---------------------------------------------------------------- Cooling Pads
 (N'Cooling Pads', N'Cooler Master NotePal X3 Cooling Pad', N'Cooler Master',
  N'Large fan cooling pad that lowers laptop temperatures during gaming. // • Fan: 200mm blue LED, adjustable speed // • Fits laptops up to 17" // • Height adjustable, metal mesh surface // • Powered by USB (pass-through port included)', 1250.00, 'ACC-COOL-CM-X3', 8, 1),
 (N'Cooling Pads', N'Cooler Master NotePal U3 Plus Cooling Pad', N'Cooler Master',
  N'Three movable fans: place them right under your laptop''s hot spots. // • Fans: 3x 80mm, movable // • Fits laptops up to 19" // • Aluminium mesh surface // • Powered by USB, speed control', 1450.00, 'ACC-COOL-CM-U3P', 5, 1),

 -- ---------------------------------------------------------------- Hubs & Docks
 (N'Hubs & Docks', N'Anker 7-in-1 USB-C Hub', N'Anker',
  N'Turns one USB-C port into a full workstation. // • 4K HDMI (30Hz) // • 100W power delivery pass-through // • 2x USB-A 5Gbps + USB-C data // • SD and microSD card readers // • Aluminium body', 1650.00, 'ACC-HUB-ANK-7IN1', 15, 1),
 (N'Hubs & Docks', N'ORICO 7-Port USB 3.0 Hub with Power Switches', N'ORICO',
  N'Seven extra USB ports, each with its own on/off switch. // • 7x USB-A 3.0 (5Gbps) // • Individual power switches with LEDs // • 1 m cable, optional 12V power adapter port // • Plug and play, no drivers', 1050.00, 'ACC-HUB-ORI-7P', 10, 1),

 -- ---------------------------------------------------------------- Headsets
 (N'Headsets', N'HP H360 Stereo Headset with Microphone', N'HP',
  N'Lightweight headset for online classes and calls. // • Noise-cancelling boom microphone // • Over-ear cushions for long sessions // • 3.5mm jack (works with laptops and phones) // • In-line volume control', 600.00, 'ACC-HS-HP-H360', 18, 1),
 (N'Headsets', N'HyperX Cloud II Gaming Headset', N'HyperX',
  N'Comfortable gaming headset with virtual 7.1 surround sound. // • Drivers: 53mm // • Detachable noise-cancelling microphone // • Memory-foam ear cushions // • USB sound card + 3.5mm jack // • Works with PC, PS5, Xbox, Switch', 3900.00, 'ACC-HS-HYX-CLD2', 7, 1),
 (N'Headsets', N'Logitech G PRO X Gaming Headset', N'Logitech',
  N'Pro-grade wired headset used by esports players. // • Drivers: 50mm PRO-G graphene-free hybrid mesh // • Detachable mic with Blue VO!CE filters // • DTS Headphone:X 2.0 surround // • Aluminium and steel frame, memory-foam pads', 5200.00, 'ACC-HS-LOG-GPROX', 4, 1),

 -- ---------------------------------------------------------------- Laptop Stands
 (N'Laptop Stands', N'Aluminium Adjustable Laptop Stand', NULL,
  N'Raises the screen to eye level for better posture and airflow. // • Fits 10-17" laptops, holds up to 10 kg // • Height and angle adjustable // • Anti-slip silicone pads // • Folds flat for travel', 750.00, 'ACC-STD-ALU-ADJ', 25, 1),
 (N'Laptop Stands', N'Foldable Wooden Laptop Bed Tray', NULL,
  N'Work or study comfortably from the bed or sofa. // • Natural bamboo surface, 60 x 35 cm // • Folding legs // • Fits laptops up to 17" // • Also works as a breakfast tray', 650.00, 'ACC-STD-BED-TRAY', 12, 1),

 -- ---------------------------------------------------------------- Webcams
 (N'Webcams', N'Logitech Brio 4K Ultra HD Webcam', N'Logitech',
  N'Sharp video for meetings, online classes and streaming. // • Resolution: up to 4K 30fps or 1080p 60fps // • RightLight 3 with HDR for difficult lighting // • Dual noise-reducing microphones // • Windows Hello face login // • USB-C cable, privacy shutter', 7400.00, 'ACC-CAM-LOG-BRIO', 4, 1);

MERGE catalog.product AS target
USING (
  SELECT c.category_id, v.name, v.brand, REPLACE(v.description, N' // ', NCHAR(10)) AS description,
         v.price, v.sku, v.stock_qty, v.active
  FROM #p v
  JOIN catalog.category c ON c.name = v.category_name   -- we never hard-code IDs
) AS source
ON target.sku = source.sku
WHEN MATCHED THEN UPDATE SET
  category_id = source.category_id, name = source.name, brand = source.brand, description = source.description,
  price = source.price, stock_qty = source.stock_qty, active_status = source.active
WHEN NOT MATCHED THEN INSERT (category_id, name, brand, description, price, sku, stock_qty, active_status)
  VALUES (source.category_id, source.name, source.brand, source.description, source.price, source.sku, source.stock_qty, source.active);

-- Product images: photos in frontend/images/products/<sku>.jpg
-- (from Unsplash and Wikimedia Commons, credited on /credits.html).
-- 1) A database seeded before the photos existed points at the old drawings (<sku>.svg):
--    switch those rows to the photo. Any other image (an admin upload) is left alone.
UPDATE i SET image_url = '/images/products/' + LOWER(p.sku) + '.jpg'
FROM catalog.product_image i
JOIN catalog.product p ON p.product_id = i.product_id
WHERE i.image_url = '/images/products/' + LOWER(p.sku) + '.svg';

-- 2) A product gets its photo ONLY if it has no image yet,
--    so photos uploaded from the admin dashboard are never replaced.
INSERT INTO catalog.product_image (product_id, image_url, sort_order, is_primary)
SELECT p.product_id, '/images/products/' + LOWER(p.sku) + '.jpg', 1, 1
FROM catalog.product p
WHERE p.sku IN (SELECT sku FROM #p)
  AND NOT EXISTS (SELECT 1 FROM catalog.product_image i WHERE i.product_id = p.product_id);

DROP TABLE #p;

SELECT 'categories' AS t, COUNT(*) AS n FROM catalog.category
UNION ALL SELECT 'products', COUNT(*) FROM catalog.product
UNION ALL SELECT 'images', COUNT(*) FROM catalog.product_image;
GO
