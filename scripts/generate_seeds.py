#!/usr/bin/env python3
"""Generate idempotent reference-data seed SQL into supabase/seed/.

Reference data only: ISO countries (pycountry), regions, industry taxonomy,
multilingual keyword dictionary, CPV codes, funding organisations, official
currency pegs and the procurement source registry. No procurement records.

Run:  .venv/bin/python scripts/generate_seeds.py
"""
from __future__ import annotations

import json
import pathlib
import unicodedata

import pycountry

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "supabase" / "seed"


def q(v) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return str(v)
    if isinstance(v, (list, tuple)):
        return "array[" + ",".join(q(x) for x in v) + "]::text[]" if v else "'{}'::text[]"
    if isinstance(v, dict):
        return q(json.dumps(v, ensure_ascii=False)) + "::jsonb"
    return "'" + str(v).replace("'", "''") + "'"


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return " ".join("".join(c if c.isalnum() else " " for c in s).split())


# ---------------------------------------------------------------------------
# Regions & countries
# ---------------------------------------------------------------------------
REGIONS = [
    ("GCC", "Gulf Cooperation Council", 1),
    ("MENA", "Middle East & North Africa", 2),
    ("SSA", "Sub-Saharan Africa", 3),
    ("CA", "Central Asia", 4),
    ("SA", "South Asia", 5),
    ("SEA", "Southeast Asia", 6),
    ("EA", "East Asia & Pacific", 7),
    ("EUR", "Europe", 8),
    ("AM", "Americas", 9),
]

REGION_MEMBERS = {
    "GCC": "SA AE QA OM KW BH",
    "MENA": "EG MA DZ TN LY JO LB SY IQ IR YE PS IL DJ MR EH",
    "SSA": "KE TZ ZA UG RW NG GH ET ZM SN MZ AO BJ BW BF BI CM CV CF TD KM CG CD CI GQ ER SZ GA GM GN GW LS LR MG MW ML MU NA NE ST SC SL SO SS SD TG ZW RE YT SH",
    "CA": "UZ KZ KG TJ TM AF AZ AM GE MN",
    "SA": "PK IN BD LK NP BT MV",
    "SEA": "MY ID PH VN TH KH LA MM SG BN TL",
    "EA": "CN JP KR KP TW HK MO AU NZ PG FJ SB VU WS TO KI FM MH PW NR TV",
    "EUR": "AL AD AT BY BE BA BG HR CY CZ DK EE FI FR DE GR HU IS IE IT XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH TR UA GB VA FO GI GL IM JE GG AX",
    "AM": "US CA MX GT BZ SV HN NI CR PA CU DO HT JM BS BB TT AG DM GD KN LC VC BR AR CL CO PE VE EC BO PY UY GY SR PR",
}
REGION_OF = {c: r for r, members in REGION_MEMBERS.items() for c in members.split()}

TIERS = {
    1: "SA AE QA OM KW BH",
    2: "KE TZ ZA UG RW NG GH ET ZM SN MA EG MZ",
    3: "UZ KZ KG TJ TM",
    4: "PK MY ID BD LK PH VN NP",
}
TIER_OF = {c: t for t, members in TIERS.items() for c in members.split()}

CURRENCY = {
    "SA": "SAR", "AE": "AED", "QA": "QAR", "OM": "OMR", "KW": "KWD", "BH": "BHD", "KE": "KES", "TZ": "TZS",
    "ZA": "ZAR", "UG": "UGX", "RW": "RWF", "NG": "NGN", "GH": "GHS", "ET": "ETB", "ZM": "ZMW", "SN": "XOF",
    "MA": "MAD", "EG": "EGP", "MZ": "MZN", "UZ": "UZS", "KZ": "KZT", "KG": "KGS", "TJ": "TJS", "TM": "TMT",
    "PK": "PKR", "MY": "MYR", "ID": "IDR", "BD": "BDT", "LK": "LKR", "PH": "PHP", "VN": "VND", "NP": "NPR",
    "US": "USD", "GB": "GBP", "CN": "CNY", "IN": "INR", "TR": "TRY", "JP": "JPY", "KR": "KRW",
}
LANGS = {
    "SA": ["ar"], "AE": ["ar", "en"], "QA": ["ar"], "OM": ["ar"], "KW": ["ar"], "BH": ["ar"], "KE": ["en", "sw"],
    "TZ": ["sw", "en"], "ZA": ["en"], "UG": ["en"], "RW": ["en", "fr", "rw"], "NG": ["en"], "GH": ["en"],
    "ET": ["am", "en"], "ZM": ["en"], "SN": ["fr"], "MA": ["ar", "fr"], "EG": ["ar"], "MZ": ["pt"],
    "UZ": ["uz", "ru"], "KZ": ["kk", "ru"], "KG": ["ky", "ru"], "TJ": ["tg", "ru"], "TM": ["tk", "ru"],
    "PK": ["en", "ur"], "MY": ["ms", "en"], "ID": ["id"], "BD": ["bn", "en"], "LK": ["si", "ta", "en"],
    "PH": ["en", "fil"], "VN": ["vi"], "NP": ["ne", "en"],
}
TIMEZONES = {
    "SA": "Asia/Riyadh", "AE": "Asia/Dubai", "QA": "Asia/Qatar", "OM": "Asia/Muscat", "KW": "Asia/Kuwait",
    "BH": "Asia/Bahrain", "KE": "Africa/Nairobi", "TZ": "Africa/Dar_es_Salaam", "ZA": "Africa/Johannesburg",
    "UG": "Africa/Kampala", "RW": "Africa/Kigali", "NG": "Africa/Lagos", "GH": "Africa/Accra",
    "ET": "Africa/Addis_Ababa", "ZM": "Africa/Lusaka", "SN": "Africa/Dakar", "MA": "Africa/Casablanca",
    "EG": "Africa/Cairo", "MZ": "Africa/Maputo", "UZ": "Asia/Tashkent", "KZ": "Asia/Almaty",
    "KG": "Asia/Bishkek", "TJ": "Asia/Dushanbe", "TM": "Asia/Ashgabat", "PK": "Asia/Karachi",
    "MY": "Asia/Kuala_Lumpur", "ID": "Asia/Jakarta", "BD": "Asia/Dhaka", "LK": "Asia/Colombo",
    "PH": "Asia/Manila", "VN": "Asia/Ho_Chi_Minh", "NP": "Asia/Kathmandu",
}

# Spellings observed in official sources (World Bank STEP, AIIB, OCDS) and common variants.
EXTRA_ALIASES = {
    "Kyrgyz Republic": "KG", "Kyrgyzstan": "KG", "Turkiye": "TR", "Türkiye": "TR", "Turkey": "TR",
    "Egypt, Arab Republic of": "EG", "Arab Republic of Egypt": "EG", "Egypt": "EG",
    "Tanzania": "TZ", "Tanzania, United Republic of": "TZ", "United Republic of Tanzania": "TZ",
    "Congo, Democratic Republic of": "CD", "Democratic Republic of the Congo": "CD", "Congo, Dem. Rep.": "CD", "DRC": "CD",
    "Congo, Republic of": "CG", "Republic of Congo": "CG", "Congo, Rep.": "CG",
    "Cote d'Ivoire": "CI", "Côte d'Ivoire": "CI", "Ivory Coast": "CI",
    "Lao People's Democratic Republic": "LA", "Lao PDR": "LA", "Laos": "LA",
    "Vietnam": "VN", "Viet Nam": "VN", "Korea, Republic of": "KR", "South Korea": "KR", "Republic of Korea": "KR",
    "Iran, Islamic Republic of": "IR", "Iran": "IR", "Yemen, Republic of": "YE", "Yemen": "YE",
    "Gambia, The": "GM", "The Gambia": "GM", "Micronesia, Federated States of": "FM",
    "Bahamas, The": "BS", "Venezuela, Republica Bolivariana de": "VE", "Bolivia": "BO",
    "Moldova": "MD", "Russia": "RU", "Russian Federation": "RU", "Syria": "SY", "Syrian Arab Republic": "SY",
    "West Bank and Gaza": "PS", "Palestine": "PS", "Kosovo": "XK", "Macedonia, former Yugoslav Republic of": "MK",
    "North Macedonia": "MK", "Eswatini": "SZ", "Swaziland": "SZ", "Cabo Verde": "CV", "Cape Verde": "CV",
    "Sao Tome and Principe": "ST", "São Tomé and Príncipe": "ST", "Timor-Leste": "TL", "East Timor": "TL",
    "St. Lucia": "LC", "St. Vincent and the Grenadines": "VC", "St. Kitts and Nevis": "KN",
    "Hong Kong SAR, China": "HK", "Taiwan, China": "TW", "Macao SAR, China": "MO", "Somalia, Federal Republic of": "SO",
    "UAE": "AE", "U.A.E.": "AE", "KSA": "SA", "Kingdom of Saudi Arabia": "SA", "Saudi Arabia": "SA",
    "United States of America": "US", "USA": "US", "United Kingdom": "GB", "UK": "GB", "Great Britain": "GB",
    "Czechia": "CZ", "Czech Republic": "CZ", "Slovak Republic": "SK", "Brunei": "BN",
    "Pakistan, Islamic Republic of": "PK", "Bangladesh, People's Republic of": "BD",
    "Myanmar": "MM", "Burma": "MM", "Kazakstan": "KZ", "Uzbekistan, Republic of": "UZ",
    "Kosovo, Republic of": "XK", "Netherlands, The": "NL", "Holland": "NL", "China, People's Republic of": "CN",
    "People's Republic of China": "CN", "PRC": "CN", "Korea, Democratic People's Republic of": "KP",
}


def countries_sql() -> str:
    out = ["-- Regions & countries (ISO 3166-1 via pycountry)"]
    for code, name, order in REGIONS:
        out.append(f"insert into public.regions (code, name, sort_order) values ({q(code)}, {q(name)}, {order}) "
                   "on conflict (code) do update set name = excluded.name, sort_order = excluded.sort_order;")
    rows = []
    aliases: dict[str, tuple[str, str]] = {}
    all_codes = set()
    for c in pycountry.countries:
        code = c.alpha_2
        all_codes.add(code)
        name = getattr(c, "common_name", None) or c.name
        tier = TIER_OF.get(code)
        rows.append(
            f"({q(code)},{q(c.alpha_3)},{q(name)},{q(getattr(c, 'official_name', None))},{q(REGION_OF.get(code))},"
            f"{q(tier)},{q(tier is not None)},{q(tier is not None)},{q(CURRENCY.get(code))},{q(LANGS.get(code, []))},"
            f"{q(TIMEZONES.get(code))})"
        )
        for alias in {c.name, name, getattr(c, "official_name", None), c.alpha_3, code}:
            if alias:
                aliases[norm(alias)] = (code, alias)
    # Kosovo is not in ISO 3166-1 but appears in World Bank data (user-assigned code XK).
    rows.append("('XK','XKX','Kosovo','Republic of Kosovo','EUR',null,false,false,'EUR','{}'::text[],'Europe/Belgrade')")
    all_codes.add("XK")
    for alias, code in EXTRA_ALIASES.items():
        if code in all_codes:
            aliases[norm(alias)] = (code, alias)
    out.append(
        "insert into public.countries (code, code3, name, official_name, region_code, priority_tier, is_target, "
        "collection_enabled, currency_code, languages, timezone) values\n  " + ",\n  ".join(rows) +
        "\non conflict (code) do update set name = excluded.name, official_name = excluded.official_name, "
        "region_code = excluded.region_code, priority_tier = excluded.priority_tier, is_target = excluded.is_target, "
        "currency_code = coalesce(excluded.currency_code, public.countries.currency_code), "
        "languages = excluded.languages, timezone = excluded.timezone;"
    )
    alias_rows = [f"({q(a)},{q(code)},{q(orig)})" for a, (code, orig) in sorted(aliases.items()) if a]
    out.append("insert into public.country_aliases (alias_normalized, country_code, alias) values\n  " +
               ",\n  ".join(alias_rows) + "\non conflict (alias_normalized) do update set country_code = excluded.country_code;")
    return "\n".join(out)


# ---------------------------------------------------------------------------
# Industry taxonomy & multilingual keywords
#   (code, name, parent, description, requires_energy_context, subcontract_category, core, cpv)
# ---------------------------------------------------------------------------
INDUSTRIES = [
    ("solar_epc", "Solar EPC projects", None, "Engineering, procurement and construction of solar PV plants", False, False, True, ["09332000", "45251100"]),
    ("utility_solar", "Utility-scale solar power plants", "solar_epc", "Grid-connected solar parks, typically 5 MW and above", False, False, True, []),
    ("commercial_solar", "Commercial solar installations", "solar_epc", "Solar for commercial buildings, campuses, public facilities", False, False, True, []),
    ("industrial_solar", "Industrial solar installations", "solar_epc", "Captive solar for factories and industrial sites", False, False, True, []),
    ("rooftop_solar", "Rooftop solar projects", "solar_epc", "Rooftop PV systems on buildings", False, False, True, ["45261215"]),
    ("pv_systems", "Photovoltaic systems", "solar_epc", "PV system design, supply and installation", False, True, True, ["09331200", "31712331"]),
    ("pv_module_supply", "Solar panel procurement", "pv_systems", "Supply of PV modules", False, True, True, ["09331000", "09331200"]),
    ("inverter_supply", "Solar inverter procurement", "pv_systems", "Supply of PV and hybrid inverters", False, True, True, []),
    ("solar_street_lighting", "Solar street lighting", None, "Solar-powered street and area lighting", False, True, True, ["34928500", "34928510"]),
    ("solar_water_pumping", "Solar water pumping", None, "Solar-powered pumping for water supply and irrigation", False, True, True, []),
    ("rural_electrification", "Rural electrification", None, "Electricity access programmes for rural areas", False, False, True, []),
    ("mini_grid", "Mini-grid development", None, "Isolated or grid-tied mini-grids", False, False, True, []),
    ("microgrid", "Microgrid development", "mini_grid", "Microgrids for campuses, islands and facilities", False, False, True, []),
    ("bess", "Battery energy storage systems", None, "Battery storage for grid, C&I and hybrid systems", False, True, True, ["31440000"]),
    ("hybrid_renewable", "Hybrid renewable energy systems", None, "Solar-diesel, solar-wind and storage hybrids", False, False, True, []),
    ("substations", "Electrical substations", "power_infrastructure", "Substation design, construction and equipment", False, True, True, ["45232220"]),
    ("transmission", "Transmission infrastructure", "power_infrastructure", "High-voltage transmission lines", False, True, True, ["45231400"]),
    ("distribution", "Distribution infrastructure", "power_infrastructure", "MV/LV distribution networks", False, True, True, ["65310000"]),
    ("electrical_engineering", "Electrical engineering", None, "Electrical design and engineering services", False, True, True, []),
    ("engineering_consultancy", "Engineering consultancy", None, "Design, supervision and owner's engineer services (energy context)", True, True, True, ["71314000"]),
    ("project_management", "Project management", None, "Project management consultancy (energy context)", True, True, True, []),
    ("mep_works", "Mechanical and electrical works", None, "Mechanical, electrical and electromechanical works", False, True, True, ["45310000", "45317000"]),
    ("feasibility_studies", "Renewable energy feasibility studies", None, "Feasibility and resource assessment (energy context)", True, True, True, []),
    ("om", "Operations and maintenance", None, "O&M of power and solar assets (energy context)", True, True, True, ["50532000"]),
    ("energy_efficiency", "Energy efficiency", None, "Efficiency audits, retrofits and demand-side programmes", False, False, True, ["71314300"]),
    ("electrical_equipment_supply", "Electrical equipment supply", None, "Transformers, switchgear, cables, meters", False, True, True, ["31170000", "31214000"]),
    ("power_infrastructure", "Power infrastructure", None, "Generation, grid and electricity-sector infrastructure", False, False, True, ["09310000"]),
    ("epc_general", "Engineering, procurement and construction", None, "EPC / turnkey contracting (energy context)", True, False, True, []),
    ("renewable_energy", "Renewable energy (general)", None, "Renewable and clean energy programmes", False, False, True, ["09330000"]),
    ("civil_works", "Civil works", None, "Civil and structural works (energy context)", True, True, False, []),
    ("commissioning_testing", "Commissioning and testing", None, "Testing and commissioning of electrical systems (energy context)", True, True, False, []),
    ("technical_manpower", "Technical manpower", None, "Supply of technical staff (energy context)", True, True, False, []),
]

# (industry, language, term, match_type, weight)
K = []


def kw(ind: str, lang: str, terms: str, weight: float = 1.0, match: str = "phrase"):
    for t in terms.split("|"):
        t = t.strip()
        if t:
            K.append((ind, lang, t, match, weight))


# --- Solar core (high weight) ---
kw("pv_systems", "en", "solar|photovoltaic|photo-voltaic|solar pv|solar power|solar energy|solar plant|solar park|solar farm|solar system|solar systems|solar installation|solar panels|solar panel|solar modules", 3)
kw("pv_systems", "en", "pv", 1.0, "word")
kw("pv_systems", "fr", "solaire|photovoltaïque|photovoltaique|photovoltaïques|centrale solaire|panneaux solaires|énergie solaire|energie solaire", 3)
kw("pv_systems", "pt", "fotovoltaico|fotovoltaica|painéis solares|paineis solares|energia solar|central solar", 3)
kw("pv_systems", "ar", "طاقة شمسية|الطاقة الشمسية|ألواح شمسية|الألواح الشمسية|الخلايا الشمسية|كهروضوئية|الكهروضوئية|محطة طاقة شمسية|الطاقة الكهروضوئية", 3)
kw("pv_systems", "ru", "солнечн|фотоэлектрическ|фотовольтаическ", 3, "prefix")
kw("pv_systems", "ru", "СЭС", 2.5, "word")
kw("pv_systems", "uz", "quyosh panel|quyosh elektr|quyosh energiya|fotoelektr", 3)
kw("pv_systems", "tr", "güneş enerjisi|güneş paneli|güneş panelleri|fotovoltaik|güneş enerji santrali", 3)
kw("pv_systems", "tr", "GES", 2.0, "word")
kw("pv_systems", "ms", "tenaga solar|panel solar|tenaga suria|fotovoltaik|solar fotovoltaik", 3)
kw("pv_systems", "id", "tenaga surya|panel surya|energi surya|fotovoltaik|pembangkit listrik tenaga surya", 3)
kw("pv_systems", "id", "PLTS", 3, "word")
kw("pv_systems", "sw", "nishati ya jua|umeme wa jua|umeme jua|paneli za jua|mifumo ya jua", 3)
kw("utility_solar", "en", "solar park|solar farm|utility-scale solar|utility scale solar|grid-connected solar|grid connected solar|solar power plant|solar power station|mwp|mw solar|megawatt solar", 3)
kw("utility_solar", "fr", "centrale photovoltaïque|centrale solaire|parc solaire", 3)
kw("rooftop_solar", "en", "rooftop solar|roof-top solar|rooftop pv|solar rooftop|roof mounted solar|roof-mounted solar", 3)
kw("rooftop_solar", "fr", "solaire en toiture|toitures solaires", 3)
kw("rooftop_solar", "id", "pv atap|plts atap", 3)
kw("commercial_solar", "en", "solar for public buildings|solarization|solarisation|solarize|solarise|solar for schools|solar for health|solar for hospitals|solar for health facilities|net metering", 2.5)
kw("industrial_solar", "en", "captive solar|industrial solar|solar for industry|solar for factories", 2.5)
kw("pv_module_supply", "en", "pv modules|solar modules|photovoltaic modules|solar panels supply|supply of solar panels|supply of solar|supply of pv", 3)
kw("pv_module_supply", "fr", "modules photovoltaïques|fourniture de panneaux solaires", 3)
kw("inverter_supply", "en", "inverter|inverters|solar inverter|hybrid inverter|string inverter", 2)
kw("inverter_supply", "fr", "onduleur|onduleurs", 2)
kw("inverter_supply", "ru", "инвертор", 2, "prefix")
kw("inverter_supply", "ar", "عاكس|العاكسات|انفرتر", 2)
kw("inverter_supply", "ms", "penyongsang", 2)
kw("solar_street_lighting", "en", "solar street light|solar street lights|solar street lighting|solar streetlight|solar streetlights|solar lighting|solar lamps|solar lanterns", 3)
kw("solar_street_lighting", "en", "street lighting|streetlights|street lights|public lighting", 1.5)
kw("solar_street_lighting", "fr", "éclairage public solaire|eclairage public solaire|lampadaires solaires|éclairage public", 2.5)
kw("solar_street_lighting", "ar", "إنارة الشوارع|انارة الشوارع|الإنارة العامة", 2)
kw("solar_street_lighting", "id", "penerangan jalan umum|pju tenaga surya|lampu jalan tenaga surya", 2.5)
kw("solar_street_lighting", "sw", "taa za barabarani", 2)
kw("solar_water_pumping", "en", "solar water pumping|solar pumping|solar pump|solar pumps|solar-powered borehole|solar powered borehole|solar powered water|solar-powered water|solar irrigation|solar powered irrigation", 3)
kw("solar_water_pumping", "fr", "pompage solaire|pompes solaires|pompe solaire|forages solaires", 3)
kw("solar_water_pumping", "ar", "مضخات المياه بالطاقة الشمسية|مضخات شمسية", 3)
kw("solar_water_pumping", "id", "pompa air tenaga surya|pompa tenaga surya", 3)
kw("solar_water_pumping", "sw", "pampu za maji za sola|pampu za jua", 3)
# --- Access & grids ---
kw("rural_electrification", "en", "rural electrification|electrification|electricity access|energy access|last mile connections|last-mile connections|household connections|grid extension", 2)
kw("rural_electrification", "fr", "électrification rurale|electrification rurale|électrification|accès à l'électricité|acces a l electricite", 2)
kw("rural_electrification", "pt", "electrificação rural|eletrificação rural|electrificação", 2)
kw("rural_electrification", "ar", "كهربة الريف|كهربة القرى|الكهرباء الريفية", 2)
kw("rural_electrification", "ru", "электрификац", 2, "prefix")
kw("rural_electrification", "id", "listrik desa|elektrifikasi", 2)
kw("rural_electrification", "sw", "umeme vijijini|usambazaji umeme vijijini", 2)
kw("mini_grid", "en", "mini-grid|mini-grids|minigrid|minigrids|mini grid|mini grids|off-grid|off grid|isolated grid|island grid", 3)
kw("mini_grid", "fr", "mini-réseau|mini-réseaux|mini réseau|mini-reseaux|hors réseau|hors-réseau", 3)
kw("mini_grid", "pt", "mini-rede|mini-redes|fora da rede", 3)
kw("microgrid", "en", "microgrid|microgrids|micro-grid|micro-grids|micro grid", 3)
kw("microgrid", "fr", "micro-réseau|micro-réseaux", 3)
kw("bess", "en", "battery energy storage|battery storage|energy storage system|energy storage systems|bess|lithium battery|lithium-ion batteries|storage batteries|grid-scale storage", 3)
kw("bess", "fr", "stockage d'énergie|stockage par batteries|batteries de stockage", 3)
kw("bess", "ar", "تخزين الطاقة|بطاريات التخزين", 3)
kw("bess", "ru", "систем накопления энергии|накопител энерги", 3, "prefix")
kw("bess", "tr", "enerji depolama|batarya depolama", 3)
kw("bess", "id", "penyimpanan energi|baterai penyimpanan", 3)
kw("hybrid_renewable", "en", "hybrid power|solar-diesel|solar diesel hybrid|solar hybrid|hybrid renewable|hybrid system|pv-diesel|wind-solar|solar-wind", 2.5)
kw("hybrid_renewable", "fr", "système hybride|centrale hybride|hybride solaire", 2.5)
kw("substations", "en", "substation|substations|sub-station|switchyard|switching station|grid station|primary substation", 3)
kw("substations", "fr", "poste de transformation|postes de transformation|sous-station|sous-stations|poste source", 3)
kw("substations", "pt", "subestação|subestações|subestacao", 3)
kw("substations", "ar", "محطة تحويل|محطات تحويل|محطة التحويل|المحطات الفرعية|محطة فرعية", 3)
kw("substations", "ru", "подстанци", 3, "prefix")
kw("substations", "uz", "podstansiya|podstansiyalar", 3)
kw("substations", "tr", "trafo merkezi|şalt sahası|trafo merkezleri", 3)
kw("substations", "id", "gardu induk", 3)
kw("substations", "ms", "pencawang", 3)
kw("transmission", "en", "transmission line|transmission lines|transmission network|overhead line|overhead lines|interconnector|high voltage line|power line|power lines|kv line|kv lines|kv transmission", 3)
kw("transmission", "fr", "ligne de transport|lignes de transport|ligne haute tension|lignes haute tension|ligne électrique|interconnexion électrique", 3)
kw("transmission", "pt", "linha de transmissão|linhas de transmissão", 3)
kw("transmission", "ar", "خطوط نقل|خط نقل|خطوط النقل الكهربائي|شبكة النقل", 3)
kw("transmission", "ru", "линии электропередачи|линий электропередачи|линия электропередачи", 3)
kw("transmission", "ru", "ЛЭП|ВЛ", 2.5, "word")
kw("transmission", "uz", "elektr uzatish liniya", 3)
kw("transmission", "tr", "iletim hattı|enerji iletim hattı", 3)
kw("transmission", "id", "saluran transmisi|jaringan transmisi|sutt|sutet", 3)
kw("distribution", "en", "distribution network|distribution networks|distribution line|distribution lines|distribution transformer|distribution transformers|low voltage network|medium voltage|lv network|mv network|lv lines|mv lines|network rehabilitation|distribution system|electricity distribution", 2.5)
kw("distribution", "fr", "réseau de distribution|réseaux de distribution|basse tension|moyenne tension", 2.5)
kw("distribution", "pt", "rede de distribuição|média tensão|baixa tensão", 2.5)
kw("distribution", "ar", "شبكة التوزيع|شبكات التوزيع|شبكات توزيع الكهرباء|الجهد المتوسط|الجهد المنخفض", 2.5)
kw("distribution", "ru", "распределительн сет|распределительных сетей", 2.5, "prefix")
kw("distribution", "tr", "dağıtım şebekesi|dağıtım hattı", 2.5)
kw("distribution", "id", "jaringan distribusi|jaringan tegangan menengah|jaringan tegangan rendah", 2.5)
kw("power_infrastructure", "en", "power plant|power station|power generation|electricity|electric power|electrical power|power sector|power grid|national grid|grid connection|energy sector|utility|kv|kwh|megawatt|mw", 1.0)
kw("power_infrastructure", "fr", "centrale électrique|électricité|electricite|réseau électrique|énergie électrique", 1.0)
kw("power_infrastructure", "pt", "electricidade|eletricidade|energia eléctrica|energia elétrica", 1.0)
kw("power_infrastructure", "ar", "الكهرباء|محطة توليد|توليد الكهرباء|الطاقة الكهربائية|الشبكة الكهربائية", 1.0)
kw("power_infrastructure", "ru", "электроэнерг|электростанц|электроснабжен", 1.0, "prefix")
kw("power_infrastructure", "uz", "elektr energiya|elektr stansiya|elektr ta'minot", 1.0)
kw("power_infrastructure", "tr", "enerji santrali|elektrik enerjisi|elektrik şebekesi", 1.0)
kw("power_infrastructure", "id", "pembangkit listrik|ketenagalistrikan|tenaga listrik|jaringan listrik", 1.0)
kw("power_infrastructure", "ms", "stesen janakuasa|bekalan elektrik|tenaga elektrik", 1.0)
kw("power_infrastructure", "sw", "umeme|nishati", 1.0, "word")
kw("renewable_energy", "en", "renewable energy|renewable|renewables|clean energy|green energy|wind power|wind farm|hydropower|mini-hydro|small hydro|geothermal|biomass|waste-to-energy|green hydrogen", 2)
kw("renewable_energy", "fr", "énergies renouvelables|énergie renouvelable|energies renouvelables|énergie propre", 2)
kw("renewable_energy", "pt", "energias renováveis|energia renovável", 2)
kw("renewable_energy", "ar", "الطاقة المتجددة|الطاقات المتجددة|طاقة متجددة|الطاقة النظيفة", 2)
kw("renewable_energy", "ru", "возобновляем", 2, "prefix")
kw("renewable_energy", "uz", "qayta tiklanuvchi energiya|muqobil energiya", 2)
kw("renewable_energy", "tr", "yenilenebilir enerji", 2)
kw("renewable_energy", "id", "energi terbarukan|energi baru terbarukan", 2)
kw("renewable_energy", "ms", "tenaga boleh diperbaharui|tenaga diperbaharui", 2)
kw("renewable_energy", "sw", "nishati jadidifu|nishati mbadala", 2)
# --- Engineering & services ---
kw("electrical_engineering", "en", "electrical engineering|electrical design|power system study|power systems study|load flow|protection coordination|electrical consultant", 2)
kw("electrical_engineering", "fr", "ingénierie électrique|études électriques", 2)
kw("mep_works", "en", "electrical works|electrical installation|electrical installations|electro-mechanical|electromechanical|mechanical and electrical|m&e works|mep works|electrical and mechanical", 2)
kw("mep_works", "fr", "travaux électriques|installations électriques|électromécanique|electromecanique|électricité bâtiment", 2)
kw("mep_works", "ar", "أعمال كهربائية|الأعمال الكهربائية|الأعمال الكهروميكانيكية|أعمال الكهروميكانيك", 2)
kw("mep_works", "ru", "электромонтажн", 2, "prefix")
kw("mep_works", "tr", "elektrik tesisatı|elektrik işleri|elektromekanik", 2)
kw("mep_works", "id", "instalasi listrik|pekerjaan mekanikal elektrikal|mekanikal elektrikal", 2)
kw("mep_works", "ms", "kerja-kerja elektrik|kerja elektrik", 2)
kw("electrical_equipment_supply", "en", "transformer|transformers|switchgear|ring main unit|circuit breakers|power cables|electric cables|energy meters|smart meters|prepaid meters|conductors|capacitor banks|generator sets|generators", 2)
kw("electrical_equipment_supply", "fr", "transformateurs|transformateur|appareillage électrique|câbles électriques|compteurs d'électricité|compteurs électriques|groupes électrogènes", 2)
kw("electrical_equipment_supply", "ar", "محولات كهربائية|المحولات|كابلات كهربائية|عدادات كهربائية|قواطع", 2)
kw("electrical_equipment_supply", "ru", "трансформатор|силов кабел|счетчик электроэнерги", 2, "prefix")
kw("electrical_equipment_supply", "tr", "transformatör|elektrik kablosu|elektrik sayacı", 2)
kw("electrical_equipment_supply", "id", "trafo distribusi|kabel listrik|meter listrik|kwh meter", 2)
kw("energy_efficiency", "en", "energy efficiency|energy audit|energy audits|energy saving|energy conservation|led retrofit|led lighting|efficient lighting|demand side management", 2)
kw("energy_efficiency", "fr", "efficacité énergétique|efficacite energetique|audit énergétique|économies d'énergie", 2)
kw("energy_efficiency", "ar", "كفاءة الطاقة|ترشيد الطاقة|ترشيد استهلاك الكهرباء", 2)
kw("energy_efficiency", "ru", "энергоэффективност|энергосбережен", 2, "prefix")
kw("energy_efficiency", "tr", "enerji verimliliği", 2)
kw("energy_efficiency", "id", "efisiensi energi|konservasi energi", 2)
kw("om", "en", "operation and maintenance|operations and maintenance|o&m|maintenance of solar|maintenance of the power|maintenance services for", 2)
kw("om", "fr", "exploitation et maintenance|exploitation et entretien|maintenance des installations", 2)
kw("om", "ar", "التشغيل والصيانة|تشغيل وصيانة", 2)
kw("om", "ru", "эксплуатация и техническое обслуживание|техническое обслуживание", 2)
kw("om", "tr", "işletme ve bakım", 2)
kw("om", "id", "operasi dan pemeliharaan", 2)
kw("feasibility_studies", "en", "feasibility study|feasibility studies|pre-feasibility|prefeasibility|resource assessment|solar resource|grid impact study|technical assessment", 2)
kw("feasibility_studies", "fr", "étude de faisabilité|études de faisabilité|etude de faisabilite", 2)
kw("feasibility_studies", "ar", "دراسة جدوى|دراسات الجدوى", 2)
kw("feasibility_studies", "ru", "технико-экономическ", 2, "prefix")
kw("feasibility_studies", "tr", "fizibilite", 2)
kw("feasibility_studies", "id", "studi kelayakan", 2)
kw("engineering_consultancy", "en", "consulting services|consultancy services|engineering consultancy|design and supervision|supervision consultant|construction supervision|owner's engineer|owners engineer|detailed design|consulting firm", 1.5)
kw("engineering_consultancy", "fr", "maîtrise d'œuvre|maitrise d'oeuvre|ingénieur conseil|bureau d'études|bureau d'etudes|contrôle et surveillance|supervision des travaux", 1.5)
kw("engineering_consultancy", "ar", "استشارات هندسية|خدمات استشارية|الإشراف على التنفيذ|الإشراف الهندسي", 1.5)
kw("engineering_consultancy", "ru", "проектирован|технический надзор|консультационн", 1.5, "prefix")
kw("engineering_consultancy", "tr", "mühendislik danışmanlık|müşavirlik", 1.5)
kw("engineering_consultancy", "id", "konsultan perencana|konsultan pengawas|jasa konsultansi", 1.5)
kw("project_management", "en", "project management consultant|project management consultancy|project management services|pmc services", 1.5)
kw("project_management", "fr", "assistance à maîtrise d'ouvrage|gestion de projet", 1.5)
kw("epc_general", "en", "epc|engineering, procurement and construction|engineering procurement and construction|design, supply and installation|design, supply, install|design supply and install|supply and installation|supply, installation|turnkey|design-build|design and build|supply, install and commission|installation and commissioning", 2)
kw("epc_general", "fr", "conception, fourniture et installation|fourniture et installation|fourniture et pose|clé en main|cle en main|conception-réalisation", 2)
kw("epc_general", "pt", "fornecimento e instalação|chave na mão", 2)
kw("epc_general", "ar", "تصميم وتوريد وتركيب|توريد وتركيب|تسليم المفتاح", 2)
kw("epc_general", "ru", "под ключ|поставка и монтаж", 2)
kw("epc_general", "tr", "anahtar teslim|temin ve montaj", 2)
kw("epc_general", "id", "rancang bangun|pengadaan dan pemasangan", 2)
kw("civil_works", "en", "civil works|civil engineering works|foundations|earthworks", 1)
kw("commissioning_testing", "en", "commissioning|testing and commissioning|pre-commissioning", 1.5)
kw("commissioning_testing", "fr", "mise en service|essais et mise en service", 1.5)
kw("technical_manpower", "en", "technical staff|technicians|electricians|manpower supply", 1)

NEGATIVE = [
    ("pv_systems", "en", "solar plexus"), ("pv_systems", "en", "solarium"), ("pv_systems", "en", "parasol"),
    ("pv_systems", "fr", "procès-verbal"), ("pv_systems", "fr", "proces-verbal"), ("pv_systems", "fr", "pv de réception"),
    ("power_infrastructure", "en", "utility vehicle"), ("power_infrastructure", "en", "utility vehicles"),
    ("power_infrastructure", "en", "sport utility"), ("electrical_equipment_supply", "en", "transformer toys"),
]


def industries_sql() -> str:
    out = ["-- Industry taxonomy"]
    # parents first
    ordered = sorted(INDUSTRIES, key=lambda r: (r[2] is not None,))
    for i, (code, name, parent, desc, ctx, sub, core, cpv) in enumerate(ordered):
        out.append(
            "insert into public.industries (code, name, parent_code, description, requires_energy_context, "
            "subcontract_category, is_core, cpv_codes, sort_order) values "
            f"({q(code)},{q(name)},null,{q(desc)},{q(ctx)},{q(sub)},{q(core)},{q(cpv)},{i}) "
            "on conflict (code) do update set name = excluded.name, description = excluded.description, "
            "requires_energy_context = excluded.requires_energy_context, subcontract_category = excluded.subcontract_category, "
            "is_core = excluded.is_core, cpv_codes = excluded.cpv_codes, sort_order = excluded.sort_order;"
        )
    for code, _, parent, *_ in INDUSTRIES:
        if parent:
            out.append(f"update public.industries set parent_code = {q(parent)} where code = {q(code)};")
    rows = [f"({q(i)},{q(t)},{q(l)},{q(m)},{w},false)" for i, l, t, m, w in K]
    rows += [f"({q(i)},{q(t)},{q(l)},'phrase',1.0,true)" for i, l, t in NEGATIVE]
    out.append("insert into public.keywords (industry_code, term, language, match_type, weight, is_negative) values\n  " +
               ",\n  ".join(rows) +
               "\non conflict (industry_code, term, language) do update set match_type = excluded.match_type, "
               "weight = excluded.weight, is_negative = excluded.is_negative;")
    cpv = [
        ("09310000", "Electricity", "power_infrastructure"), ("09330000", "Solar energy", "renewable_energy"),
        ("09331000", "Solar panels", "pv_module_supply"), ("09331200", "Solar photovoltaic modules", "pv_module_supply"),
        ("09332000", "Solar installation", "solar_epc"), ("31712331", "Photovoltaic cells", "pv_module_supply"),
        ("45261215", "Solar panel roof-covering work", "rooftop_solar"), ("45251100", "Construction work for power plant", "power_infrastructure"),
        ("45231400", "Construction work for electricity power lines", "transmission"), ("45232220", "Substation construction work", "substations"),
        ("45310000", "Electrical installation work", "mep_works"), ("45317000", "Other electrical installation work", "mep_works"),
        ("31170000", "Transformers", "electrical_equipment_supply"), ("31214000", "Switchgear", "electrical_equipment_supply"),
        ("31440000", "Batteries", "bess"), ("34928500", "Street-lighting equipment", "solar_street_lighting"),
        ("34928510", "Street-lighting columns", "solar_street_lighting"), ("65310000", "Electricity distribution", "distribution"),
        ("71314000", "Energy and related services", "engineering_consultancy"), ("71314300", "Energy-efficiency consultancy services", "energy_efficiency"),
        ("50532000", "Repair and maintenance services of electrical machinery, apparatus and associated equipment", "om"),
    ]
    out.append("insert into public.procurement_codes (scheme, code, description, industry_code) values\n  " +
               ",\n  ".join(f"('cpv',{q(c)},{q(d)},{q(i)})" for c, d, i in cpv) +
               "\non conflict (scheme, code) do update set description = excluded.description, industry_code = excluded.industry_code;")
    return "\n".join(out)


FUNDERS = [
    ("WB", "World Bank (IBRD/IDA)", "multilateral", "https://www.worldbank.org", None),
    ("ADB", "Asian Development Bank", "multilateral", "https://www.adb.org", None),
    ("AFDB", "African Development Bank", "multilateral", "https://www.afdb.org", None),
    ("AIIB", "Asian Infrastructure Investment Bank", "multilateral", "https://www.aiib.org", None),
    ("ISDB", "Islamic Development Bank", "multilateral", "https://www.isdb.org", None),
    ("UN", "United Nations system (UNGM)", "multilateral", "https://www.ungm.org", None),
    ("GOV-ZA", "Government of South Africa", "government", "https://www.treasury.gov.za", "ZA"),
    ("GOV-TZ", "Government of Tanzania", "government", "https://www.ppra.go.tz", "TZ"),
]


def funders_sql() -> str:
    rows = [f"({q(c)},{q(n)},{q(t)},{q(w)},{q(cc)})" for c, n, t, w, cc in FUNDERS]
    return ("-- Funding organisations\ninsert into public.funding_organizations (code, name, org_type, website, country_code) values\n  " +
            ",\n  ".join(rows) + "\non conflict (code) do update set name = excluded.name, website = excluded.website;")


def pegs_sql() -> str:
    # Official fixed USD pegs published by the respective central banks. Stored
    # with base 'USD-PEG' so they never mix with ECB market reference rates.
    pegs = [
        ("SAR", "3.75", "Saudi Central Bank (SAMA) official USD peg", "https://www.sama.gov.sa"),
        ("AED", "3.6725", "Central Bank of the UAE official USD peg", "https://www.centralbank.ae"),
        ("QAR", "3.64", "Qatar Central Bank official USD peg", "https://www.qcb.gov.qa"),
        ("OMR", "0.3845", "Central Bank of Oman official USD peg", "https://cbo.gov.om"),
        ("BHD", "0.376", "Central Bank of Bahrain official USD peg", "https://www.cbb.gov.bh"),
    ]
    rows = [f"('USD-PEG',{q(c)},{r},'2000-01-01',{q(s)},{q(u)})" for c, r, s, u in pegs]
    # base_currency is char(3); store pegs with base 'USD' (rate = units per USD)
    rows = [r.replace("'USD-PEG'", "'USD'") for r in rows]
    return ("-- Official fixed currency pegs (units per 1 USD)\n"
            "insert into public.exchange_rates (base_currency, currency, rate, rate_date, source, source_url) values\n  " +
            ",\n  ".join(rows) + "\non conflict do nothing;")


# ---------------------------------------------------------------------------
# Source registry — facts verified on 2026-12-08 (see SOURCE_REGISTRY.md)
# ---------------------------------------------------------------------------
SOURCES = [
    dict(key="worldbank_notices", name="World Bank Procurement Notices", organization_name="World Bank",
         official_website="https://projects.worldbank.org/en/projects-operations/procurement",
         source_type="api", api_endpoint="https://search.worldbank.org/api/v2/procnotices",
         documentation_url="https://datacatalog.worldbank.org/search/dataset/0037795/world-bank-procurement-notices",
         license_name="Creative Commons Attribution 4.0", license_url="https://datacatalog.worldbank.org/public-licenses#cc-by",
         permitted_use="Reuse including commercial with attribution (CC BY 4.0).", redistribution_status="attribution_required",
         attribution_text="Source: World Bank Procurement Notices (CC BY 4.0).",
         data_categories=["tenders", "awards", "plans"], refresh_frequency="Daily (continuous publication)",
         sync_interval_minutes=180, rate_limit_per_minute=30, allowed_hosts=["search.worldbank.org"],
         status="under_investigation", enabled=True, connector_key="worldbank_notices",
         config={"page_size": 500, "overlap_days": 3, "initial_lookback_days": 60, "store_scope": "enabled_countries_or_relevant"},
         known_limitations="Date-range parameters (strdate/enddate) are ignored by the API; incremental sync pages newest-first until the watermark. Deadline times have no stated timezone (borrower local time assumed unknown). Award notices embed supplier details in HTML.",
         verification_notes="2026-12-08: API returned 429,692 notices; fields id, notice_type, noticedate, submission_deadline_date, project_id, bid_reference_no, procurement_method_*, contact_* verified. qterm and project_ctry_code filters verified."),
    dict(key="worldbank_awards", name="World Bank Contract Awards in Investment Project Financing", organization_name="World Bank",
         official_website="https://financesone.worldbank.org/d/DS00005", source_type="api",
         api_endpoint="https://datacatalogapi.worldbank.org/dexapps/fone/api/apiservice",
         documentation_url="https://financesone.worldbank.org/d/DS00005",
         license_name="Creative Commons Attribution 4.0", license_url="http://creativecommons.org/licenses/by/4.0/legalcode",
         permitted_use="Reuse including commercial with attribution (CC BY 4.0).", redistribution_status="attribution_required",
         attribution_text="Source: World Bank Finances One — Contract Awards in Investment Project Financing (CC BY 4.0).",
         data_categories=["awards"], refresh_frequency="Daily", sync_interval_minutes=720, rate_limit_per_minute=10,
         allowed_hosts=["datacatalogapi.worldbank.org"], status="under_investigation", enabled=True, connector_key="worldbank_awards",
         config={"page_size": 1000, "fiscal_years_back": 1, "dataset_id": "DS00005", "resource_id": "RS00005"},
         known_limitations="Investment Project Financing awards only (not World Bank corporate procurement). JV contract values are split equally among members by the publisher. Supplier country is place of registration. No subcontractor data. API ignores sorting; sync is by fiscal year. API enforces rate limits (HTTP 429).",
         verification_notes="2026-12-08: count=300,282 rows; filters fiscal_year=, borrower_country_code='KE', and LIKE verified."),
    dict(key="za_etenders_ocds", name="South Africa eTenders OCDS API", organization_name="National Treasury (South Africa)",
         country_code="ZA", coverage_countries=["ZA"], official_website="https://data.etenders.gov.za/", source_type="ocds_api",
         api_endpoint="https://ocds-api.etenders.gov.za/api/OCDSReleases",
         documentation_url="https://ocds-api.etenders.gov.za/swagger/v1/swagger.json",
         license_name="Open Data Commons Public Domain Dedication and License (PDDL) 1.0",
         license_url="https://opendatacommons.org/licenses/pddl/1-0/",
         permitted_use="Public domain dedication; reuse permitted.", redistribution_status="permitted",
         attribution_text="Source: National Treasury eTenders OCDS data (PDDL).",
         data_categories=["tenders", "awards", "contracts"], refresh_frequency="Daily", sync_interval_minutes=240,
         rate_limit_per_minute=20, allowed_hosts=["ocds-api.etenders.gov.za"], status="under_investigation", enabled=True,
         connector_key="za_etenders_ocds", config={"page_size": 100, "overlap_days": 2, "initial_lookback_days": 30},
         known_limitations="PageSize above ~100 returns empty responses; intermittent HTTP 500s. Tender status field is blank (status derived from tenderPeriod). Titles are often reference numbers; descriptions carry scope. Recent API releases rarely include awards.",
         verification_notes="2026-12-08: releases with tenderPeriod, procuringEntity, documents verified; PageSize 100 ≈ 6 s/page."),
    dict(key="za_etenders_bulk", name="South Africa eTenders monthly OCDS files", organization_name="National Treasury (South Africa)",
         country_code="ZA", coverage_countries=["ZA"], official_website="https://data.etenders.gov.za/Home/ReleasesFiles",
         source_type="ocds_bulk", api_endpoint="https://data.etenders.gov.za/Home/DownloadFile/",
         documentation_url="https://data.etenders.gov.za/Home/LearnMore",
         license_name="Open Data Commons Public Domain Dedication and License (PDDL) 1.0",
         license_url="https://opendatacommons.org/licenses/pddl/1-0/", permitted_use="Public domain dedication; reuse permitted.",
         redistribution_status="permitted", attribution_text="Source: National Treasury eTenders OCDS data (PDDL).",
         data_categories=["tenders", "awards", "contracts"], refresh_frequency="Monthly", sync_interval_minutes=10080,
         rate_limit_per_minute=6, allowed_hosts=["data.etenders.gov.za"], status="under_investigation", enabled=True,
         connector_key="za_etenders_bulk", config={"months_back": 3},
         known_limitations="Monthly files use capitalised package keys and non-standard supplier objects. Observed award values inconsistent with contract values (e.g. ×100) — flagged, not corrected. Supplier party contact points may contain buyer contacts — not imported as supplier contacts.",
         verification_notes="2026-12-08: June 2026 file — 1,525 releases, 16 with awards, 9 with contracts."),
    dict(key="aiib_project_procurement", name="AIIB Project Procurement Opportunities", organization_name="Asian Infrastructure Investment Bank",
         official_website="https://www.aiib.org/en/opportunities/business/project-procurement/list.html", source_type="web_listing",
         api_endpoint="https://www.aiib.org/en/opportunities/business/project-procurement/_common/ppo-data-all.js",
         license_name="AIIB website terms of use", license_url="https://www.aiib.org/en/terms-of-use/index.html",
         permitted_use="Public listing published by AIIB; robots.txt permits the path. Commercial redistribution not confirmed.",
         redistribution_status="internal_use_only", attribution_text="Source: Asian Infrastructure Investment Bank project procurement listing.",
         data_categories=["tenders", "awards", "plans"], refresh_frequency="As published (several per week)",
         sync_interval_minutes=720, rate_limit_per_minute=6, allowed_hosts=["www.aiib.org"], status="under_investigation", enabled=True,
         connector_key="aiib_project_procurement", config={},
         known_limitations="Listing is a JavaScript data file behind the official page; record identity is derived from date + project + document link. Values are free text. Many notices only link a PDF.",
         verification_notes="2026-12-08: data file ~447 KB, records include notices, procurement plans and contract awards (contractor, price)."),
    dict(key="tz_nest_ocds", name="Tanzania NeST OCDS API", organization_name="Public Procurement Regulatory Authority (Tanzania)",
         country_code="TZ", coverage_countries=["TZ"], official_website="https://data.nest.go.tz/ocds", source_type="ocds_api",
         api_endpoint="https://nest.go.tz/gateway/nest-data-portal-api/api/releases",
         documentation_url="https://data.nest.go.tz/ocds", license_name="Pending review (see data.nest.go.tz/license)",
         license_url="https://data.nest.go.tz/license", permitted_use="Pending licence review.", redistribution_status="unknown",
         data_categories=["tenders", "awards"], refresh_frequency="Unknown", sync_interval_minutes=720, rate_limit_per_minute=10,
         allowed_hosts=["nest.go.tz"], status="under_investigation", enabled=False, connector_key="ocds_generic",
         config={"style": "nest", "page_size": 100},
         known_limitations="API host nest.go.tz is not yet reachable from the collection environment (network allowlist).",
         verification_notes="2026-12-08: portal documents releases/records endpoints with offset/limit and since parameters; not yet called."),
    dict(key="adb_procurement", name="Asian Development Bank Procurement", organization_name="Asian Development Bank",
         official_website="https://www.adb.org/business/project-procurement", source_type="open_data_download",
         api_endpoint=None, documentation_url="https://data.adb.org/dataset/operational-procurement-database",
         license_name="ADB terms of use (pending review)", license_url="https://www.adb.org/terms-use",
         permitted_use="Pending review.", redistribution_status="unknown", data_categories=["tenders", "awards", "plans"],
         refresh_frequency="Unknown", sync_interval_minutes=1440, rate_limit_per_minute=6, allowed_hosts=["data.adb.org", "www.adb.org"],
         status="restricted", enabled=False, connector_key=None, config={},
         known_limitations="www.adb.org and data.adb.org returned HTTP 403 to automated requests (bot protection). Access protections are not bypassed; requires an authorised data feed or manual download approval.",
         verification_notes="2026-12-08: HTTP 403 on data.adb.org dataset page."),
    dict(key="afdb_procurement", name="African Development Bank Procurement", organization_name="African Development Bank",
         official_website="https://www.afdb.org/en/projects-and-operations/procurement", source_type="web_listing",
         documentation_url="https://www.afdb.org/en/documents/category/contract-awards", license_name="AfDB terms of use (pending review)",
         license_url="https://www.afdb.org/en/terms-and-conditions", permitted_use="Pending review.", redistribution_status="unknown",
         data_categories=["tenders", "awards"], refresh_frequency="Unknown", sync_interval_minutes=1440, rate_limit_per_minute=6,
         allowed_hosts=["www.afdb.org"], status="restricted", enabled=False, config={},
         known_limitations="www.afdb.org returned HTTP 403 to automated requests. Not bypassed; requires authorised access.",
         verification_notes="2026-12-08: HTTP 403 on procurement page."),
    dict(key="ungm_notices", name="UN Global Marketplace Notices", organization_name="United Nations Global Marketplace",
         official_website="https://www.ungm.org/Public/Notice", source_type="web_listing",
         license_name="UNGM terms of use (pending review)", license_url="https://www.ungm.org/Public/TermsOfUse",
         permitted_use="Pending review; UNGM offers paid Tender Alert Service.", redistribution_status="unknown",
         data_categories=["tenders", "awards"], refresh_frequency="Continuous", sync_interval_minutes=1440, rate_limit_per_minute=6,
         allowed_hosts=["www.ungm.org"], status="restricted", enabled=False, config={},
         known_limitations="robots.txt returned HTTP 403 to automated clients; notice detail requires registration. Needs authorised access (e.g. subscription/email feed).",
         verification_notes="2026-12-08: notice listing page reachable (HTTP 200) but robots.txt blocked; no automated collection."),
    dict(key="isdb_procurement", name="Islamic Development Bank Project Procurement", organization_name="Islamic Development Bank",
         official_website="https://www.isdb.org/project-procurement", source_type="web_listing", license_name="Pending review",
         permitted_use="Pending review.", redistribution_status="unknown", data_categories=["tenders", "awards"],
         refresh_frequency="Unknown", sync_interval_minutes=1440, rate_limit_per_minute=6, allowed_hosts=["www.isdb.org"],
         status="under_investigation", enabled=False, config={},
         known_limitations="HTTPS request redirects to plain HTTP, which the collection environment does not permit. Investigation pending.",
         verification_notes="2026-12-08: 301 redirect to http://www.isdb.org/project-procurement/."),
    dict(key="ocds_registry", name="Open Contracting Data Registry (generic OCDS adapter)", organization_name="Open Contracting Partnership",
         official_website="https://data.open-contracting.org/en/search/", source_type="ocds_bulk",
         license_name="Per-publication licence", permitted_use="Each dataset must be reviewed individually.",
         redistribution_status="unknown", data_categories=["tenders", "awards", "contracts"], refresh_frequency="Varies",
         sync_interval_minutes=10080, rate_limit_per_minute=6, allowed_hosts=["data.open-contracting.org"],
         status="under_investigation", enabled=False, connector_key="ocds_generic", config={},
         known_limitations="Container entry for the reusable OCDS adapter; individual publications are registered as separate sources once reviewed.",
         verification_notes="2026-12-08: registry search page reachable."),
]

SOURCE_COLS = ["key", "name", "organization_name", "country_code", "coverage_countries", "official_website", "source_type",
               "api_endpoint", "documentation_url", "auth_requirements", "license_name", "license_url", "permitted_use",
               "redistribution_status", "attribution_text", "data_categories", "refresh_frequency", "sync_interval_minutes",
               "rate_limit_per_minute", "allowed_hosts", "status", "enabled", "connector_key", "connector_version", "config",
               "known_limitations", "verification_notes"]
ENUM_CASTS = {"source_type": "::public.source_type", "redistribution_status": "::public.redistribution_status",
              "status": "::public.source_status"}


def sources_sql() -> str:
    out = ["-- Procurement source registry (facts verified 2026-12-08). Status/enabled are only set on first insert;",
           "-- afterwards they are owned by the worker and administrators."]
    for s in SOURCES:
        s = {"auth_requirements": "none", "coverage_countries": [], "country_code": None, "connector_version": "1.0.0",
             "api_endpoint": None, "documentation_url": None, "connector_key": None, "attribution_text": None,
             "license_url": None, "license_name": None, "permitted_use": None, **s}
        vals = ",".join(q(s[c]) + ENUM_CASTS.get(c, "") for c in SOURCE_COLS)
        updates = ", ".join(f"{c} = excluded.{c}" for c in SOURCE_COLS
                            if c not in ("key", "status", "enabled", "config"))
        out.append(f"insert into public.procurement_sources ({', '.join(SOURCE_COLS)}) values ({vals})\n"
                   f"on conflict (key) do update set {updates}, config = public.procurement_sources.config || excluded.config;")
        out.append(
            "insert into public.source_permissions (source_id, permission_type, summary, evidence_url, allows_automated_access, "
            "allows_commercial_use, allows_redistribution, requires_attribution, reviewed_by) "
            f"select id, 'license', {q(s.get('permitted_use') or 'Pending review')}, {q(s.get('license_url'))}, "
            f"{q(s['enabled'])}, "
            f"{'true' if s['redistribution_status'] in ('permitted','attribution_required') else 'null'}, "
            f"{'true' if s['redistribution_status'] in ('permitted','attribution_required') else ('false' if s['redistribution_status']=='internal_use_only' else 'null')}, "
            f"{'true' if s['redistribution_status']=='attribution_required' else 'null'}, 'initial source review' "
            f"from public.procurement_sources where key = {q(s['key'])} "
            "and not exists (select 1 from public.source_permissions p where p.source_id = procurement_sources.id and p.permission_type = 'license');"
        )
    return "\n".join(out)


def settings_sql() -> str:
    weights = {"technical": 30, "eligibility": 25, "commercial": 15, "geographic": 10, "experience": 10, "timing": 10}
    return ("-- Platform defaults\n"
            "insert into public.application_settings (organization_id, key, value, description) values "
            f"(null, 'matching.default_weights', {q(weights)}, 'Default opportunity scoring weights (percent)'), "
            f"(null, 'matching.thresholds', {q({'high_match': 70, 'notify_min': 60, 'relevance_min': 15})}, 'Score thresholds'), "
            f"(null, 'ingestion.store_scope', {q({'mode': 'enabled_countries_or_relevant', 'relevance_min': 15})}, 'Which source records are persisted') "
            "on conflict do nothing;")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "01_reference.sql").write_text(
        "-- GENERATED by scripts/generate_seeds.py — do not edit by hand.\n" +
        "\n\n".join([countries_sql(), industries_sql(), funders_sql(), pegs_sql(), settings_sql()]) + "\n")
    (OUT / "02_sources.sql").write_text(
        "-- GENERATED by scripts/generate_seeds.py — do not edit by hand.\n" + sources_sql() + "\n")
    print(f"Wrote seeds: {len(list(pycountry.countries))} countries, {len(INDUSTRIES)} industries, {len(K)} keywords, {len(SOURCES)} sources")


if __name__ == "__main__":
    main()
