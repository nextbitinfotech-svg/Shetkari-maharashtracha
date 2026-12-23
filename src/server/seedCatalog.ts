import { count, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appSettings, comboPlans, courses, crops, type CropGuidanceStages } from '../db/schema.ts';

function buildDefaultGuidance(
  cropEn: string,
  cropMr: string,
  season: string,
): CropGuidanceStages {
  return {
    introduction: `${cropMr} (${cropEn}) — ${season} हंगामातील प्रमुख नगदी व अन्नधान्य पीक मार्गदर्शन. योग्य नियोजन, बियाणे निवड आणि पाणी व्यवस्थापनामुळे उत्पादनात शाश्वत वाढ होते.`,
    landPreparation: `उन्हाळ्यात खोल नांगरट करून जमीन तापू द्यावी. कुळवाच्या पाळ्या देऊन जमीन भुसभुशीत करावी आणि हेक्टरी १० ते १५ टन चांगले कुजलेले शेणखत मिसळावे.`,
    seedSelection: `प्रमाणित व रोगप्रतिकारक वाणांची निवड करावी. पेरणीपूर्वी शिफारस केलेल्या जैविक किंवा बुरशीनाशक बीजप्रक्रियेचा वापर करावा.`,
    sowing: `योग्य ओल व तापमान पाहून शिफारस केलेल्या अंतरावर पेरणी करावी. अंतर व रोपांची संख्या योग्य ठेवल्याने हवा खेळती राहते.`,
    fertilizerManagement: `माती परीक्षण अहवालानुसार नत्र, स्फुरद व पालाश तसेच सूक्ष्म अन्नद्रव्यांचे संतुलित हप्ते द्यावेत.`,
    irrigation: `पिकाच्या संवेदनशील वाढीच्या अवस्थेत ठिबक किंवा तुषार सिंचनाद्वारे पाणी द्यावे. पाण्याचा निचरा होण्याची व्यवस्था ठेवावी.`,
    diseaseIdentification: `पाने, खोड व फळांवरील लक्षणांची नियमित पाहणी करावी. प्राथमिक लक्षणे दिसताच संबंधित रोग माहिती विभागाचा संदर्भ घ्यावा.`,
    pestManagement: `कामगंध सापळे, पिवळे/निळे चिकट सापळे आणि एकात्मिक कीड व्यवस्थापनाचा अवलंब करावा.`,
    cropProtection: `केवळ लेबल क्लेमनुसार शिफारस केलेल्या घटकांचा सुरक्षिततेच्या नियमांचे पालन करून वापर करावा. फवारणी करताना संरक्षक साधने वापरावीत.`,
    harvesting: `पीक परिपक्वतेची लक्षणे तपासून योग्य वेळी काढणी करावी, जेणेकरून मालाची प्रतवारी व वजन टिकून राहील.`,
    postHarvestGuidance: `काढणीनंतर योग्य वाळवणूक, प्रतवारी (ग्रेडिंग) आणि स्वच्छ कोरड्या जागी साठवणूक करावी.`,
    advancedTechniques: `ठिबकद्वारे विद्राव्य खते (फर्टिगेशन), मल्चिंग पेपर आणि हवामान आधारित पीक सल्ल्याचा वापर करावा.`,
  };
}

const INITIAL_CROPS = [
  {
    slug: 'cotton',
    nameMr: 'कापूस',
    nameHi: 'कपास',
    nameEn: 'Cotton',
    descriptionMr:
      'विदर्भ, मराठवाडा आणि खानदेशातील प्रमुख नगदी पीक — बोंडअळी नियंत्रण, खत व्यवस्थापन व ठिबक सिंचन तंत्रज्ञान.',
    descriptionHi:
      'प्रमुख नकदी फसल — गुलाबी सुंडी नियंत्रण, संतुलित पोषण और ड्रिप सिंचाई प्रबंधन।',
    descriptionEn:
      'Maharashtra’s primary fibre crop — bollworm IPM, balanced nutrition, and drip fertigation management.',
    season: 'Kharif',
    imageUrl: '/src/assets/images/crop_cotton_1797480376628.jpg',
    subscriptionPriceInr: 99,
    accessDurationDays: 365,
    isPublished: true,
    isFeatured: true,
    sortOrder: 1,
    guidanceJson: buildDefaultGuidance('Cotton', 'कापूस', 'खरीप'),
  },
  {
    slug: 'soybean',
    nameMr: 'सोयाबीन',
    nameHi: 'सोयाबीन',
    nameEn: 'Soybean',
    descriptionMr:
      'उच्च उत्पादकतेसाठी बीबीएफ (BBF) पेरणी पद्धत, रायझोबियम बीजप्रक्रिया आणि कीड-रोग नियंत्रण मार्गदर्शन.',
    descriptionHi:
      'उच्च उत्पादन के लिए BBF बुवाई तकनीक, बीज उपचार और कीट-रोग प्रबंधन मार्गदर्शन।',
    descriptionEn:
      'High-yield Broad Bed Furrow (BBF) sowing, Rhizobium seed treatment, and pest protection.',
    season: 'Kharif',
    imageUrl: '/src/assets/images/crop_soybean_1797480373359.jpg',
    subscriptionPriceInr: 99,
    accessDurationDays: 365,
    isPublished: true,
    isFeatured: true,
    sortOrder: 2,
    guidanceJson: buildDefaultGuidance('Soybean', 'सोयाबीन', 'खरीप'),
  },
  {
    slug: 'tur',
    nameMr: 'तूर',
    nameHi: 'अरहर (तूर)',
    nameEn: 'Tur (Pigeon Pea)',
    descriptionMr:
      'लागवड अंतर, शेंगा पोखरणाऱ्या अळीचे नियंत्रण, मर रोग व्यवस्थापन आणि आंतरपीक नियोजन.',
    descriptionHi:
      'सही कतार दूरी, फली छेदक नियंत्रण, उकठा रोग प्रबंधन और अंतरफसल योजना।',
    descriptionEn:
      'Optimal spacing, pod borer IPM, wilt management, and intercropping strategies.',
    season: 'Kharif',
    imageUrl: null,
    subscriptionPriceInr: 99,
    accessDurationDays: 365,
    isPublished: true,
    isFeatured: true,
    sortOrder: 3,
    guidanceJson: buildDefaultGuidance('Tur (Pigeon Pea)', 'तूर', 'खरीप'),
  },
  {
    slug: 'chickpea',
    nameMr: 'हरभरा',
    nameHi: 'चना',
    nameEn: 'Chickpea (Gram)',
    descriptionMr:
      'रब्बी हंगामातील महत्त्वाचे कडधान्य — घाटेअळी व्यवस्थापन, ओलावा संवर्धन आणि फवारणी वेळापत्रक.',
    descriptionHi:
      'रबी की प्रमुख दलहन फसल — इल्ली प्रबंधन, नमी संरक्षण और सिंचाई समय सारणी।',
    descriptionEn:
      'Rabi pulse crop — pod borer control, soil moisture conservation, and critical irrigation timing.',
    season: 'Rabi',
    imageUrl: null,
    subscriptionPriceInr: 99,
    accessDurationDays: 365,
    isPublished: true,
    isFeatured: true,
    sortOrder: 4,
    guidanceJson: buildDefaultGuidance('Chickpea', 'हरभरा', 'रब्बी'),
  },
];

let catalogEnsured = false;

export async function ensureInitialCatalog(): Promise<void> {
  if (catalogEnsured) return;
  try {
    const [{ value: cropCount }] = await db.select({ value: count() }).from(crops);
    if (Number(cropCount) === 0) {
      await db.insert(crops).values(INITIAL_CROPS).onConflictDoNothing();
    }

    // One-time removal of Grapes & Pomegranate requested by admin (won't delete if re-added later)
    const removalKey = 'migration_remove_grapes_pomegranate_v1';
    const existingMarker = await db
      .select({ key: appSettings.key })
      .from(appSettings)
      .where(eq(appSettings.key, removalKey))
      .limit(1);
    if (existingMarker.length === 0) {
      await db.delete(crops).where(inArray(crops.slug, ['grapes', 'pomegranate']));
      await db
        .insert(appSettings)
        .values({ key: removalKey, valueJson: { appliedAt: new Date().toISOString() } })
        .onConflictDoNothing();
    }

    const [{ value: comboCount }] = await db.select({ value: count() }).from(comboPlans);
    if (Number(comboCount) === 0) {
      await db.insert(comboPlans).values({
        title: 'All Crops Combo (सर्व पिके कॉम्बो)',
        description:
          'Unlock all published crops, structured crop courses, premium PDFs, and priority Ask Admin support for one full year.',
        priceInr: 800,
        accessDurationDays: 365,
        includedFeatures: [
          'Access to all included crop learning modules',
          'All premium crop video courses & chapters',
          'Disease & Pest protection guides and PDFs',
          'Live farming sessions & recordings',
          'Ask Admin priority guidance',
        ],
        includeAllCrops: true,
        includedCropIds: [],
        isActive: true,
      });
    }

    // One-time pricing update requested by admin: all subscriptions ₹99/year, All Crops Combo ₹800/year
    const pricingKey = 'migration_pricing_99_combo_800_v1';
    const pricingMarker = await db
      .select({ key: appSettings.key })
      .from(appSettings)
      .where(eq(appSettings.key, pricingKey))
      .limit(1);
    if (pricingMarker.length === 0) {
      await db
        .update(crops)
        .set({ subscriptionPriceInr: 99, accessDurationDays: 365, updatedAt: new Date() });
      await db
        .update(courses)
        .set({ priceInr: 99, accessDurationDays: 365, updatedAt: new Date() });
      await db
        .update(comboPlans)
        .set({ priceInr: 800, accessDurationDays: 365, updatedAt: new Date() })
        .where(eq(comboPlans.includeAllCrops, true));
      await db
        .insert(appSettings)
        .values({
          key: 'launch_offer_config',
          valueJson: {
            enabled: true,
            limit: 100,
            priceInr: 99,
            comboPriceInr: 800,
          },
        })
        .onConflictDoNothing();
      await db
        .insert(appSettings)
        .values({ key: pricingKey, valueJson: { appliedAt: new Date().toISOString() } })
        .onConflictDoNothing();
    }

    await db
      .insert(appSettings)
      .values([
        {
          key: 'general',
          valueJson: {
            brandNameMr: 'शेतकरी महाराष्ट्राचा',
            brandNameEn: 'Shetkari Maharashtracha',
            supportEmail: 'support@shetkarimaharashtracha.in',
            supportPhone: '',
            defaultCurrency: 'INR',
            androidPackageId: 'com.shetkarimaharashtracha.app',
            targetApiLevel: 35,
            googlePlayBillingMode: 'google_play_billing_required_for_digital',
          },
        },
        {
          key: 'language',
          valueJson: {
            defaultLanguage: 'mr',
            enabledLanguages: ['mr', 'hi', 'en'],
            showLanguageSelectorOnFirstLaunch: true,
          },
        },
        {
          key: 'legal',
          valueJson: {
            privacyPolicy:
              'Shetkari Maharashtracha collects only essential farmer registration details (name, district, taluka, village, language, and optional crop details) to deliver localized agricultural education, manage subscriptions, and answer farmer inquiries. Farmer personal details are never sold or exposed to other farmers. You can request permanent account deletion anytime from Profile & Settings.',
            termsAndConditions:
              'All educational courses, videos, PDFs, and disease/pest reference guides on Shetkari Maharashtracha are provided for agricultural education and awareness. Farmers must always verify product labels, follow statutory safety precautions, wear protective equipment, and observe waiting periods before harvest. Digital subscriptions are non-transferable and valid for the stated duration upon server-verified payment.',
            dataSafetySummary:
              'Data collected: Name, Email, Mobile Number (for optional OTP verification), District/Taluka/Village, Farm Expense Diary entries (user-entered), and Inquiry photos (user-uploaded). Encrypted in transit via HTTPS. Account deletion supported in-app and via web request.',
          },
        },
      ])
      .onConflictDoNothing();

    catalogEnsured = true;
  } catch (error) {
    console.error('Failed to ensure initial crop catalog:', error);
  }
}
