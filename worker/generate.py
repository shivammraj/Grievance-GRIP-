"""GRIP Prompt 1: Synthetic Data Generator (~4,000 complaints over 180 days).

Generates:
- data/complaints.csv (raw synthetic complaints with PII in ~15% of texts for redaction testing)
- data/ground_truth.csv (hidden pattern labels for validation; never loaded to DB)
- data/interventions_history.csv (4 past interventions on patterns 1-4)
"""

from __future__ import annotations

import argparse
import os
import random
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

# Area centroids across the 5 pilot districts (Urban Administration)
AREAS: dict[str, list[dict[str, Any]]] = {
    "Bhopal": [
        {"block": "Bhopal Urban", "area_name": "Ward 12 Arera Colony", "lat": 23.2167, "lng": 77.4344},
        {"block": "Bhopal Urban", "area_name": "Ward 4 Kolar Road", "lat": 23.1750, "lng": 77.4180},
        {"block": "Bhopal Urban", "area_name": "Ward 18 TT Nagar", "lat": 23.2360, "lng": 77.4010},
        {"block": "Bhopal Urban", "area_name": "Ward 25MP Nagar", "lat": 23.2330, "lng": 77.4330},
        {"block": "Bhopal Urban", "area_name": "Ward 31 Shahpura", "lat": 23.2040, "lng": 77.4240},
        {"block": "Bhopal Urban", "area_name": "Ward 9 Old Bhopal", "lat": 23.2610, "lng": 77.4060},
    ],
    "Indore": [
        {"block": "Indore Zone 1", "area_name": "Ward 7 Vijay Nagar", "lat": 22.7533, "lng": 75.8937},
        {"block": "Indore Zone 2", "area_name": "Ward 14 Palasia", "lat": 22.7244, "lng": 75.8839},
        {"block": "Indore Zone 3", "area_name": "Ward 22 Rajwada", "lat": 22.7185, "lng": 75.8545},
        {"block": "Indore Zone 4", "area_name": "Ward 30 Bhawarkua", "lat": 22.6920, "lng": 75.8670},
        {"block": "Indore Zone 1", "area_name": "Ward 19 Sudama Nagar", "lat": 22.6990, "lng": 75.8330},
    ],
    "Jabalpur": [
        {"block": "Jabalpur Central", "area_name": "Ward 5 Napier Town", "lat": 23.1620, "lng": 79.9330},
        {"block": "Jabalpur East", "area_name": "Ward 11 Wright Town", "lat": 23.1580, "lng": 79.9220},
        {"block": "Jabalpur West", "area_name": "Ward 16 Adhartal", "lat": 23.2010, "lng": 79.9470},
        {"block": "Jabalpur South", "area_name": "Ward 24 Gorakhpur", "lat": 23.1440, "lng": 79.9190},
    ],
    "Gwalior": [
        {"block": "Gwalior Zone A", "area_name": "Ward 3 Lashkar", "lat": 26.2050, "lng": 78.1580},
        {"block": "Gwalior Zone B", "area_name": "Ward 10 Morar", "lat": 26.2280, "lng": 78.2210},
        {"block": "Gwalior Zone C", "area_name": "Ward 15 City Centre", "lat": 26.2120, "lng": 78.1870},
        {"block": "Gwalior Zone A", "area_name": "Ward 20 Hazira", "lat": 26.2380, "lng": 78.1650},
    ],
    "Ujjain": [
        {"block": "Ujjain North", "area_name": "Ward 2 Freeganj", "lat": 23.1820, "lng": 75.7880},
        {"block": "Ujjain South", "area_name": "Ward 8 Nanakheda", "lat": 23.1540, "lng": 75.7920},
        {"block": "Ujjain Central", "area_name": "Ward 13 Mahakal Zone", "lat": 23.1830, "lng": 75.7680},
        {"block": "Ujjain West", "area_name": "Ward 21 Rishi Nagar", "lat": 23.1680, "lng": 75.7790},
    ],
}

TAXONOMY: list[tuple[str, str]] = [
    ("Garbage", "missed collection"),
    ("Garbage", "overflowing bin"),
    ("Garbage", "illegal dumping"),
    ("Water", "no supply"),
    ("Water", "low pressure"),
    ("Water", "leakage"),
    ("Water", "contamination"),
    ("Drainage", "blocked"),
    ("Drainage", "overflow"),
    ("Streetlight", "not working"),
    ("Streetlight", "flickering"),
]

# Templates per (category, subcategory) and language (hi / hinglish / en)
TEMPLATES: dict[tuple[str, str], dict[str, list[str]]] = {
    ("Garbage", "missed collection"): {
        "hi": [
            "हमारे मोहल्ले में पिछले कई दिनों से कचरा गाड़ी नहीं आई है।",
            "वार्ड में डोर-टू-डोर कचरा संग्रहण वाहन नियमित नहीं आ रहा, गंदगी फैल रही है।",
            "सुबह से कचरा गाड़ी का इंतजार कर रहे हैं, नगर निगम की गाड़ी नहीं आई।",
            "गली में कचरा जमा हो गया है क्योंकि तीन दिन से कचरा गाड़ी नहीं आई।",
        ],
        "hinglish": [
            "Hamare area mein pichle 4 din se kachra gaadi nahi aayi hai.",
            "Door to door garbage gadi regular nahi aa rahi, gali mein badbu ho rahi hai.",
            "Subah se wait kar rahe hain par nagar nigam ki kachra gadi nahi aai.",
            "Ward mein kachra uthane wali gadi skip ho rahi hai har hafte.",
        ],
        "en": [
            "Door-to-door garbage collection van has not visited our lane for several days.",
            "Missed garbage pickup in our ward again; waste is piling up outside houses.",
            "Municipal waste collection vehicle skipped our street this morning.",
            "Garbage truck has not arrived on scheduled days, causing unhygienic conditions.",
        ],
    },
    ("Garbage", "overflowing bin"): {
        "hi": [
            "चौराहे पर रखा कचरा पेटी पूरी तरह भर चुका है और सड़क पर कचरा फैल रहा है।",
            "कॉलोनी के मुख्य डस्टबिन से कचरा बाहर गिर रहा है, बदबू आ रही है।",
            "कचरा पात्र की क्षमता कम है, रोज़ दोपहर तक कचरा बाहर बहने लगता है।",
        ],
        "hinglish": [
            "Nukkad ka dustbin roz overflow ho raha hai, kachra road par fail gaya hai.",
            "Colony ke main garbage bin ki capacity kam hai, kachra bahar gir raha hai.",
            "Bada kachra dabba full ho chuka hai, safai nahi ho rahi.",
        ],
        "en": [
            "Public garbage bin at the corner is overflowing onto the road.",
            "Community dustbin capacity is insufficient; waste spills out every afternoon.",
            "Overflowing trash container near the market is attracting stray animals.",
        ],
    },
    ("Garbage", "illegal dumping"): {
        "hi": [
            "खाली प्लॉट में लोग रात को अवैध रूप से कचरा और मलबा डाल रहे हैं।",
            "नहर के किनारे खुले में कचरा फेंका जा रहा है, तुरंत रोक लगाई जाए।",
        ],
        "hinglish": [
            "Khali plot mein kuch log roz raat ko malba aur kachra daal jate hain.",
            "Road side mein illegal dumping ho rahi hai, bahut gandagi hai.",
        ],
        "en": [
            "Illegal dumping of construction debris and waste on the vacant plot.",
            "Open dumping of garbage along the service road needs immediate action.",
        ],
    },
    ("Water", "no supply"): {
        "hi": [
            "पिछले तीन दिनों से नल में पानी नहीं आ रहा है, पीने के पानी की भारी किल्लत है।",
            "सुबह की सप्लाई में बिल्कुल पानी नहीं आया, टैंकर भी नहीं भेजा गया।",
            "पाइपलाइन में खराबी के कारण पूरी गली में जल आपूर्ति बंद है।",
        ],
        "hinglish": [
            "Pichle 3 din se nal mein bilkul paani nahi aa raha hai.",
            "Subah ki water supply band hai, peene ke paani ki bahut dikkat hai.",
            "Main pipeline issue ke karan colony mein paani nahi aa raha.",
        ],
        "en": [
            "No municipal water supply in our street for the last three days.",
            "Morning tap water supply did not arrive today; residents are facing shortage.",
            "Complete disruption of drinking water supply due to recurring line fault.",
        ],
    },
    ("Water", "low pressure"): {
        "hi": [
            "नल में पानी का प्रेशर बहुत कम आ रहा है, पहली मंजिल पर भी पानी नहीं चढ़ता।",
            "आधे घंटे के लिए बहुत धीमा पानी आता है, पाइपलाइन लीकेज लगता है।",
        ],
        "hinglish": [
            "Paani ka pressure bahut low aa raha hai, tanki bilkul nahi bhar rahi.",
            "Nal mein boond-boond paani aa raha hai, shayad line mein leak hai.",
        ],
        "en": [
            "Extremely low water pressure in taps; water barely trickles for 20 minutes.",
            "Low water pressure across the zone likely due to underground pipe leakage.",
        ],
    },
    ("Water", "leakage"): {
        "hi": [
            "मुख्य पानी की पाइपलाइन फूटने से सड़क पर हजारों लीटर पानी बह रहा है।",
            "जंक्शन के पास पाइप में लीकेज है, रोज़ सुबह पानी सड़क पर भर जाता है।",
        ],
        "hinglish": [
            "Main water pipeline mein bada leakage hai, road par paani beh raha hai.",
            "Valve ke paas pipe phoot gaya hai, saara paani waste ho raha hai.",
        ],
        "en": [
            "Major water pipeline leak near the junction wasting drinking water daily.",
            "Broken supply pipe is flooding the street during morning supply hours.",
        ],
    },
    ("Water", "contamination"): {
        "hi": [
            "नल से गंदा और बदबूदार काला पानी आ रहा है, कई लोग बीमार पड़ रहे हैं।",
            "सीवर का पानी पेयजल लाइन में मिल रहा है, पानी में तेज दुर्गंध है।",
            "पिछले दो दिनों से नल में मटमैला और दूषित पानी आ रहा है।",
        ],
        "hinglish": [
            "Nal se ganda aur badbudar paani aa raha hai, peene layak nahi hai.",
            "Drinking water mein sewer ka paani mix ho raha hai, bahut smell aa rahi hai.",
            "Ganda peela paani aa raha hai taps mein, bacche bimar ho rahe hain.",
        ],
        "en": [
            "Contaminated foul-smelling muddy water coming from household taps.",
            "Sewage appears to be mixing with the drinking water line in our block.",
            "Tap water is discolored and smells bad; urgent water quality test needed.",
        ],
    },
    ("Drainage", "blocked"): {
        "hi": [
            "मुख्य नाली कचरे और गाद से पूरी तरह जाम हो गई है, पानी निकल नहीं रहा।",
            "चेंबर बंद होने से गली में गंदा पानी खड़ा है।",
        ],
        "hinglish": [
            "Gali ki main naali silt se block ho gayi hai, paani ruka hua hai.",
            "Drainage chamber jam hai, ganda paani road par jama ho raha hai.",
        ],
        "en": [
            "Main storm drain is completely blocked with silt and plastic waste.",
            "Clogged drainage chamber causing stagnant wastewater in the lane.",
        ],
    },
    ("Drainage", "overflow"): {
        "hi": [
            "बारिश के बाद नाला ओवरफ्लो होकर घरों और दुकानों में गंदा पानी घुस रहा है।",
            "थोड़ी सी बारिश में ही नाली का पानी सड़क पर भर जाता है, निकासी नहीं है।",
            "मेनहोल से गंदा पानी लगातार बाहर उफन रहा है।",
        ],
        "hinglish": [
            "Baarish ke baad naala overflow ho gaya hai, gharo ke bahar paani bhar gaya.",
            "Halki baarish mein bhi drainage overflow ho jata hai aur road doob jati hai.",
            "Manhole se ganda paani bahar ufan raha hai.",
        ],
        "en": [
            "Drainage overflowed after rain, flooding the street and ground floors.",
            "Stormwater drain cannot handle rainfall runoff and overflows onto the road.",
            "Sewage and rainwater overflowing from the roadside drain after yesterday's rain.",
        ],
    },
    ("Streetlight", "not working"): {
        "hi": [
            "गली की सभी स्ट्रीट लाइट कई दिनों से बंद हैं, रात में पूरा अंधेरा रहता है।",
            "मुख्य मार्ग के तीन खंभों की एलईडी लाइट खराब है, दुर्घटना का डर है।",
            "पिछले महीने ठीक की गई लाइट फिर से बंद हो गई है।",
        ],
        "hinglish": [
            "Gali ki street light band padi hai, raat mein bilkul andhera rehta hai.",
            "Pole number 14 ki LED light kaam nahi kar rahi, safety issue hai.",
            "Repair ke kuch din baad hi street light phir se kharab ho gayi.",
        ],
        "en": [
            "Streetlights on our road are not working, leaving the stretch completely dark.",
            "LED streetlight was repaired last month but stopped working again.",
            "Multiple streetlamp poles are dead at night, creating a safety hazard.",
        ],
    },
    ("Streetlight", "flickering"): {
        "hi": [
            "खंभे की स्ट्रीट लाइट लगातार जल-बुझ रही है, वायरिंग में फॉल्ट लगता है।",
            "रात भर लाइट टिमटिमाती रहती है और कभी भी बंद हो जाती है।",
        ],
        "hinglish": [
            "Road ki street light blink aur flicker kar rahi hai raat bhar.",
            "Loose connection ke karan LED light bar-bar off-on ho rahi hai.",
        ],
        "en": [
            "Streetlight keeps flickering continuously due to a loose wiring fault.",
            "Intermittent flickering streetlamp outside the park needs permanent repair.",
        ],
    },
}

FAKE_NAMES = [
    "Ramesh Sharma", "Sunita Verma", "Anil Patel", "Priya Tiwari",
    "Rajesh Dubey", "Meena Joshi", "Suresh Yadav", "Kavita Gupta",
    "श्री मोहन लाल", "श्रीमती रेखा देवी", "श्री दिनेश कुमार", "श्रीमती आशा सिंह",
]

GENERIC_CLOSURES = ["closed", "disposed", "निस्तारित", "resolved", "done"]
SPECIFIC_CLOSURES = [
    "route restored, backup vehicle assigned",
    "valve replaced and pipeline pressure tested",
    "damaged LED driver and cable replaced with warranty check",
    "desilting completed and grate cleared",
    "additional 1100L bin installed and morning shift added",
]


def _pick_language(rng: random.Random) -> str:
    r = rng.random()
    if r < 0.45:
        return "hi"
    if r < 0.75:
        return "hinglish"
    return "en"


def _add_noise_and_pii(text: str, lang: str, rng: random.Random) -> str:
    # Occasional realistic typos
    if rng.random() < 0.2:
        text = text.replace("paani", rng.choice(["pani", "paani"])).replace("light", rng.choice(["lite", "light"]))
    # Insert fake PII in ~15% of texts so Prompt 2 redaction has real targets
    if rng.random() < 0.15:
        name = rng.choice(FAKE_NAMES)
        phone = f"{rng.choice(['9', '8', '7', '6'])}{rng.randint(100000000, 999999999)}"
        aadhaar = f"{rng.randint(2000, 9999)} {rng.randint(1000, 9999)} {rng.randint(1000, 9999)}"
        choice = rng.random()
        if choice < 0.45:
            prefix = "शिकायतकर्ता " if lang == "hi" else "Caller "
            text = f"{text} {prefix}{name}, mob {phone}."
        elif choice < 0.8:
            text = f"{text} Contact {phone}."
        else:
            text = f"{text} {name} ID {aadhaar}."
    return text


def _jitter_coords(lat: float, lng: float, rng: random.Random, scale: float = 0.003) -> tuple[float, float]:
    return round(lat + rng.uniform(-scale, scale), 6), round(lng + rng.uniform(-scale, scale), 6)


def generate_dataset(ref_date_str: str = "2026-11-30", seed: int = 42) -> None:
    rng = random.Random(seed)
    np_rng = np.random.default_rng(seed)
    ref_date = datetime.fromisoformat(ref_date_str).replace(hour=18, minute=0, second=0, microsecond=0)
    start_date = ref_date - timedelta(days=180)

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # Intervention dates for patterns 1-4
    # P1 (Bhopal garbage) -> strong ~60% drop
    # P2 (Indore water) -> strong ~60% drop
    # P3 (Jabalpur streetlight) -> weak ~20% drop
    # P4 (Gwalior drainage) -> no change
    int_dates = {
        "P1_BHOPAL_GARBAGE_ROUTE": ref_date - timedelta(days=45),
        "P2_INDORE_WATER_LEAK": ref_date - timedelta(days=40),
        "P3_JABALPUR_STREETLIGHT_REPAIR": ref_date - timedelta(days=35),
        "P4_GWALIOR_DRAINAGE_RAIN": ref_date - timedelta(days=30),
    }

    rain_days = [
        ref_date - timedelta(days=d)
        for d in [150, 149, 122, 121, 95, 70, 69, 44, 20, 19, 8]
    ]

    records: list[dict[str, Any]] = []
    truth: list[dict[str, Any]] = []
    cid_counter = 1

    def add_complaint(
        pattern_id: str,
        district: str,
        area_info: dict[str, Any],
        category: str,
        subcategory: str,
        created_at: datetime,
        reopen_prob: float,
        generic_closure_prob: float,
        custom_text_hint: str | None = None,
        force_open: bool = False,
        citizen_pool: list[str] | None = None,
    ) -> None:
        nonlocal cid_counter
        cid = f"CMP-{cid_counter:05d}"
        cid_counter += 1
        lang = _pick_language(rng)
        tmpl = rng.choice(TEMPLATES[(category, subcategory)][lang])
        if custom_text_hint and lang == "hi":
            tmpl = f"{custom_text_hint} {tmpl}"
        text = _add_noise_and_pii(tmpl, lang, rng)
        lat, lng = _jitter_coords(area_info["lat"], area_info["lng"], rng, scale=0.0025 if pattern_id != "NOISE" else 0.015)

        age_days = (ref_date - created_at).days
        if force_open or age_days < 3 and rng.random() < 0.7:
            status = "open"
            closed_at = None
            closure_remark = ""
            reopened_count = 0
        else:
            status = "closed"
            close_lag = rng.randint(1, min(7, max(1, age_days)))
            closed_at = created_at + timedelta(days=close_lag)
            if rng.random() < generic_closure_prob:
                closure_remark = rng.choice(GENERIC_CLOSURES)
            else:
                closure_remark = rng.choice(SPECIFIC_CLOSURES)
            reopened_count = 1 if rng.random() < reopen_prob else 0
            if reopened_count > 0 and rng.random() < 0.35:
                reopened_count += 1

        citizen_id = rng.choice(citizen_pool) if citizen_pool else f"CIT-{rng.randint(10000, 99999)}"

        records.append(
            {
                "id": cid,
                "text": text,
                "category": category,
                "subcategory": subcategory,
                "department": "Urban Administration",
                "district": district,
                "block": area_info["block"],
                "area_name": area_info["area_name"],
                "lat": lat,
                "lng": lng,
                "created_at": created_at.isoformat(),
                "status": status,
                "closed_at": closed_at.isoformat() if closed_at else "",
                "closure_remark": closure_remark,
                "reopened_count": reopened_count,
                "citizen_id": citizen_id,
            }
        )
        truth.append(
            {
                "complaint_id": cid,
                "pattern_id": pattern_id,
                "is_noise": pattern_id == "NOISE",
            }
        )

    # 1) ~60% random one-off noise (~2400 complaints) spread flatly over 180 days & all areas
    noise_citizens = [f"CIT-N-{i:05d}" for i in range(1, 2200)]
    for _ in range(2400):
        district = rng.choice(list(AREAS.keys()))
        area = rng.choice(AREAS[district])
        cat, sub = rng.choice(TAXONOMY)
        dt = start_date + timedelta(seconds=rng.randint(0, 180 * 86400))
        add_complaint(
            pattern_id="NOISE",
            district=district,
            area_info=area,
            category=cat,
            subcategory=sub,
            created_at=dt,
            reopen_prob=0.05,
            generic_closure_prob=0.45,
            citizen_pool=noise_citizens,
        )

    # 2) Pattern 1: Garbage, Ward 12 Bhopal (missed route on Mon/Thu, high reopen, ~60% drop after intervention)
    p1_area = AREAS["Bhopal"][0]
    p1_int = int_dates["P1_BHOPAL_GARBAGE_ROUTE"]
    for day_offset in range(180):
        day = start_date + timedelta(days=day_offset)
        # Cluster on Mondays (0) and Thursdays (3)
        if day.weekday() not in (0, 3):
            continue
        post_int = day >= p1_int
        count = rng.randint(2, 4) if post_int else rng.randint(6, 10)
        for _ in range(count):
            dt = day + timedelta(hours=rng.randint(7, 19), minutes=rng.randint(0, 59))
            add_complaint(
                "P1_BHOPAL_GARBAGE_ROUTE",
                "Bhopal",
                p1_area,
                "Garbage",
                "missed collection",
                dt,
                reopen_prob=0.52,
                generic_closure_prob=0.82,
                custom_text_hint="गाड़ी नहीं आई।",
            )

    # 3) Pattern 2: Water, Indore zone (no supply / low pressure from recurring leak, ~60% drop after intervention)
    p2_area = AREAS["Indore"][0]
    p2_int = int_dates["P2_INDORE_WATER_LEAK"]
    for day_offset in range(180):
        day = start_date + timedelta(days=day_offset)
        post_int = day >= p2_int
        prob = 0.35 if post_int else 0.80
        if rng.random() > prob:
            continue
        count = rng.randint(1, 2) if post_int else rng.randint(2, 4)
        for _ in range(count):
            sub = rng.choice(["no supply", "low pressure", "leakage"])
            dt = day + timedelta(hours=rng.randint(6, 20), minutes=rng.randint(0, 59))
            add_complaint(
                "P2_INDORE_WATER_LEAK",
                "Indore",
                p2_area,
                "Water",
                sub,
                dt,
                reopen_prob=0.45,
                generic_closure_prob=0.75,
            )

    # 4) Pattern 3: Streetlight, Jabalpur (fails again within 30d, generic closure, weak ~20% drop)
    p3_area = AREAS["Jabalpur"][0]
    p3_int = int_dates["P3_JABALPUR_STREETLIGHT_REPAIR"]
    p3_citizens = [f"CIT-P3-{i:03d}" for i in range(1, 45)]
    for day_offset in range(0, 180, 2):
        day = start_date + timedelta(days=day_offset)
        post_int = day >= p3_int
        count = rng.randint(2, 3) if post_int else rng.randint(2, 4)
        for _ in range(count):
            dt = day + timedelta(hours=rng.randint(18, 23), minutes=rng.randint(0, 59))
            add_complaint(
                "P3_JABALPUR_STREETLIGHT_REPAIR",
                "Jabalpur",
                p3_area,
                "Streetlight",
                "not working",
                dt,
                reopen_prob=0.58,
                generic_closure_prob=0.90,
                citizen_pool=p3_citizens,
            )

    # 5) Pattern 4: Drainage overflow, Gwalior (spikes after rainfall dates, no drop after intervention)
    p4_area = AREAS["Gwalior"][0]
    for rday in rain_days:
        for delta in (0, 1, 2):
            day = rday + timedelta(days=delta)
            if day > ref_date:
                continue
            count = rng.randint(7, 12) if delta == 0 else rng.randint(4, 7)
            for _ in range(count):
                dt = day + timedelta(hours=rng.randint(8, 21), minutes=rng.randint(0, 59))
                add_complaint(
                    "P4_GWALIOR_DRAINAGE_RAIN",
                    "Gwalior",
                    p4_area,
                    "Drainage",
                    "overflow",
                    dt,
                    reopen_prob=0.35,
                    generic_closure_prob=0.70,
                )

    # 6) Pattern 5: Garbage bin overflow, Ujjain (steady pressure, low reopen, capacity issue)
    p5_area = AREAS["Ujjain"][0]
    for day_offset in range(180):
        day = start_date + timedelta(days=day_offset)
        if rng.random() < 0.72:
            for _ in range(rng.randint(1, 2)):
                dt = day + timedelta(hours=rng.randint(9, 18), minutes=rng.randint(0, 59))
                add_complaint(
                    "P5_UJJAIN_BIN_CAPACITY",
                    "Ujjain",
                    p5_area,
                    "Garbage",
                    "overflowing bin",
                    dt,
                    reopen_prob=0.06,
                    generic_closure_prob=0.55,
                )

    # 7) Pattern 6: EMERGING issue — brand new water-contamination cluster starting only in last 5 days
    p6_area = AREAS["Bhopal"][1]
    for day_offset in range(5):
        day = ref_date - timedelta(days=4 - day_offset)
        for _ in range(rng.randint(5, 8)):
            dt = day + timedelta(hours=rng.randint(6, 21), minutes=rng.randint(0, 59))
            add_complaint(
                "P6_EMERGING_WATER_CONTAM",
                "Bhopal",
                p6_area,
                "Water",
                "contamination",
                dt,
                reopen_prob=0.25,
                generic_closure_prob=0.40,
                force_open=True,
            )

    # 8) Pattern 7: Control case — specific closure remarks, fewer reopens (Indore Ward 14)
    p7_area = AREAS["Indore"][1]
    for day_offset in range(0, 150, 3):
        day = start_date + timedelta(days=day_offset)
        for _ in range(rng.randint(2, 3)):
            dt = day + timedelta(hours=rng.randint(9, 17), minutes=rng.randint(0, 59))
            add_complaint(
                "P7_CONTROL_SPECIFIC_CLOSURE",
                "Indore",
                p7_area,
                "Drainage",
                "blocked",
                dt,
                reopen_prob=0.04,
                generic_closure_prob=0.08,
            )

    # Pad slightly if under ~4,000 so total is right around 4,000
    while len(records) < 4000:
        district = rng.choice(list(AREAS.keys()))
        area = rng.choice(AREAS[district])
        cat, sub = rng.choice(TAXONOMY)
        dt = start_date + timedelta(seconds=rng.randint(0, 180 * 86400))
        add_complaint("NOISE", district, area, cat, sub, dt, reopen_prob=0.05, generic_closure_prob=0.45)

    df = pd.DataFrame(records).sort_values("created_at").reset_index(drop=True)
    gt_df = pd.DataFrame(truth)

    interventions_df = pd.DataFrame(
        [
            {
                "id": "INT-HIST-01",
                "pattern_id": "P1_BHOPAL_GARBAGE_ROUTE",
                "district": "Bhopal",
                "area_name": p1_area["area_name"],
                "category": "Garbage",
                "action": "Assigned backup compactor van on Mon/Thu Ward 12 beat",
                "intervention_date": int_dates["P1_BHOPAL_GARBAGE_ROUTE"].date().isoformat(),
                "expected_effect": "strong_drop",
            },
            {
                "id": "INT-HIST-02",
                "pattern_id": "P2_INDORE_WATER_LEAK",
                "district": "Indore",
                "area_name": p2_area["area_name"],
                "category": "Water",
                "action": "Replaced 150m corroded distribution joint in Vijay Nagar",
                "intervention_date": int_dates["P2_INDORE_WATER_LEAK"].date().isoformat(),
                "expected_effect": "strong_drop",
            },
            {
                "id": "INT-HIST-03",
                "pattern_id": "P3_JABALPUR_STREETLIGHT_REPAIR",
                "district": "Jabalpur",
                "area_name": p3_area["area_name"],
                "category": "Streetlight",
                "action": "Issued warning to streetlamp maintenance contractor",
                "intervention_date": int_dates["P3_JABALPUR_STREETLIGHT_REPAIR"].date().isoformat(),
                "expected_effect": "weak_drop",
            },
            {
                "id": "INT-HIST-04",
                "pattern_id": "P4_GWALIOR_DRAINAGE_RAIN",
                "district": "Gwalior",
                "area_name": p4_area["area_name"],
                "category": "Drainage",
                "action": "Surface sweeping without desilting main storm chamber",
                "intervention_date": int_dates["P4_GWALIOR_DRAINAGE_RAIN"].date().isoformat(),
                "expected_effect": "no_change",
            },
        ]
    )

    df.to_csv(DATA_DIR / "complaints.csv", index=False)
    gt_df.to_csv(DATA_DIR / "ground_truth.csv", index=False)
    interventions_df.to_csv(DATA_DIR / "interventions_history.csv", index=False)

    # Print quick verification summary
    merged = df.merge(gt_df, left_on="id", right_on="complaint_id")
    print(f"Generated {len(df)} complaints (ref_date={ref_date.date()}):")
    print(merged["pattern_id"].value_counts().to_string())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ref-date", default=os.getenv("GRIP_REFERENCE_DATE", "2026-11-30"))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    generate_dataset(ref_date_str=args.ref_date, seed=args.seed)
