# Hindi copy pass (stage path)

Branch `copy/hindi-pass` from main 6caacd1. Scope: the stage path in `RUN_SHEET.md` "Demo beats" and `DEMO-SCRIPT.md` (story, brief to roles to plan the crew, console, profile + resume, pathway, trust, passport + verify page, agent, notice bar, role banner, 404). English strings, i18n keys, `data-testid` values, logic, `backend/app/llm/client.py`, `schemas.py`, `taxonomy.py` and all LLM prompts were not touched. Meaning is unchanged everywhere, including the caveats (saved answer, rules-only, not verified without a host, synthetic data, pause not a verdict).

A native Hindi speaker has not reviewed this; see "For a native speaker to double-check" at the end.

## Glossary (one term per concept)

| Concept | Hindi term | Replaced |
|---|---|---|
| volunteer | स्वयंसेवक |  |
| host | होस्ट |  |
| organiser | आयोजक |  |
| drive | अभियान | ड्राइव (backend reason lines) |
| crew / team | टीम |  |
| standby (a person) | वैकल्पिक सदस्य | विकल्प, वैकल्पिक, स्टैंडबाय |
| consent (guardian) | सहमति | अभिभावक अनुमति (अनुमति is kept for the agent mandate: स्थायी अनुमति) |
| confirm / confirmed (by a host) | पुष्टि करें / पुष्ट | पक्का / पक्के / पक्की |
| verified (record, hours, passport) | सत्यापित |  |
| approve a roster / verify hours (AI never does) | मंज़ूरी देना / सत्यापित करना | पुष्टि (collapsed both) |
| hours | घंटे |  |
| Seva Passport | सेवा पासपोर्ट |  |
| hash chain | हैश शृंखला | श्रृंखला (spelling) |
| Pathway | पाथवे | मार्ग (nav only) |
| locked / unlock | लॉक / अनलॉक | बंद, खोलें (for the locked state; खुलना is kept for "opens up") |
| simulation / simulated | सिमुलेशन / सिमुलेटेड | अभिनय, अनुकरण, नकली |
| not authentication (demo role) | लॉगिन नहीं | प्रमाणीकरण नहीं |
| truth gate | सत्य-जाँच | सत्य-द्वार |
| dropout | अनुपस्थिति (Story headline: कोई हट जाए) |  |
| opt in / show interest | रुचि जताना | रुचि दिखाना |
| integration | इंटीग्रेशन | जुड़ाव, एकीकरण |
| page | पेज | पृष्ठ |
| solver | सॉल्वर | योजना (when it meant the planner) |
| resume | रिज़्यूमे | बायोडेटा |
| attendance sheet | उपस्थिति पत्रक | हाज़िरी पत्रक |
| AI | AI (Latin) | एआई |
| MY Bharat / PIB / SevaSetu in Hindi prose | माय भारत / पीआईबी / सेवासेतु | Latin forms mixed in |
| research (agent) | रिसर्च | शोध |
| proxy measures | प्रॉक्सी माप | अनुमानित माप (that means "estimated") |

## Changes (old to new to why)

### i18n.ts (console, nav, notice bar, role banner, 404)

| Old | New | Why |
|---|---|---|
| roleSimulation: ['Role simulation', 'भूमिका का अभिनय'] | roleSimulation: ['Role simulation', 'भूमिका सिमुलेशन'] | 'अभिनय' (acting) is a literal mistranslation; term for simulation is सिमुलेशन everywhere |
| 'तय नियमों से त्वरित पठन, सहेजा नहीं गया और पुष्टि के लिए मसौदा नहीं। एआई का मसौदा अभी बन रहा है।' | 'तय नियमों से जल्दी में पढ़ा गया नतीजा; यह सहेजा नहीं गया है और पुष्टि करने लायक मसौदा भी नहीं है। AI का मसौदा अभी बन रहा है।' | Awkward literal ('त्वरित पठन'), broken grammar; 'एआई' vs 'AI' elsewhere |
| 'AI अभी बंद है। नमूना विवरण | 'AI अभी ऑफ़लाइन है। नमूना विवरण | 'बंद' reads as 'closed/shut'; the box title already says ऑफ़लाइन, so text and title now match |
| (replay मोड) | (रीप्ले मोड) | Untranslated English word in a Hindi line |
| 'योजना इस अभियान में रुचि, कौशल, समय, दूरी, अभिभावक अनुमति और विकल्प जाँचती है।' | 'सॉल्वर इस अभियान में रुचि, कौशल, समय, दूरी, अभिभावक की सहमति और वैकल्पिक सदस्य जाँचता है।' | 'योजना ... जाँचती है' mistranslates 'the planner checks'; सॉल्वर is the term used elsewhere; consent = सहमति, standby = वैकल्पिक सदस्य |
| 'AI विवरण पढ़ता है; टीम या घंटों की पुष्टि नहीं करता।' | 'AI विवरण पढ़ता है; वह न टीम को मंज़ूरी देता है, न घंटे सत्यापित करता है।' | English says approve a roster / verify hours; Hindi collapsed both into 'पुष्टि' (which we use for host confirm) |
| 'स्थानीय API से मिला मूल्यांकन। ये अनुमानित माप हैं, ज़मीनी असर नहीं।' | 'स्थानीय API से मिला मूल्यांकन। ये प्रॉक्सी माप हैं, ज़मीनी असर नहीं।' | 'proxy measures' is not 'estimated' (अनुमानित); keeps the caveat exact |
| drop: ['Simulate dropout', 'अनुपस्थिति जाँचें'] | drop: ['Simulate dropout', 'अनुपस्थिति आज़माएँ'] | 'अनुपस्थिति जाँचें' reads as 'check attendance'; the button simulates a dropout |
| standby: ['Standby', 'वैकल्पिक'] | standby: ['Standby', 'वैकल्पिक सदस्य'] | 'वैकल्पिक' alone also means 'optional' (impactOptional); standby is a person: वैकल्पिक सदस्य |
| impactStandby: ['Standby coverage', 'स्टैंडबाय कवरेज'] | impactStandby: ['Standby coverage', 'वैकल्पिक सदस्य कवरेज'] | One term for standby (वैकल्पिक सदस्य) instead of a Latin transliteration |
| impactNo_standby: ['Standby coverage', 'स्टैंडबाय कवरेज'] | impactNo_standby: ['Standby coverage', 'वैकल्पिक सदस्य कवरेज'] | Same |
| navPathway: ['Pathway', 'मार्ग'] | navPathway: ['Pathway', 'पाथवे'] | Nav said मार्ग but the page itself says पाथवे; one term |
| pathwayGroup: ['Pathway', 'मार्ग'] | pathwayGroup: ['Pathway', 'पाथवे'] | Same |
| '{a} टीम कार्ड पर, {b} मार्ग रिकॉर्ड से' | '{a} टीम कार्ड पर, {b} पाथवे रिकॉर्ड से' | Same |
| 'श्रृंखला सही मिली' | 'शृंखला सही मिली' | Spelling: शृंखला (not श्रृंखला) |
| 'श्रृंखला जाँच विफल' | 'शृंखला जाँच विफल' | Spelling |
| 'हैश श्रृंखला जाँचें' | 'हैश शृंखला जाँचें' | Spelling |
| 'हैश श्रृंखला बदलाव दिखाती है, सच्चाई नहीं। | 'हैश शृंखला बदलाव दिखाती है, सच्चाई नहीं। | Spelling |
| और हैश श्रृंखला बदलाव दर्ज करती है।' | और हैश शृंखला बदलाव दर्ज करती है।' | Spelling |
| 'बिना हस्ताक्षर का रिकॉर्ड निर्यात करें' | 'बिना हस्ताक्षर का क्रेडेंशियल एक्सपोर्ट करें' | English says 'credential' (rendering it 'record' dropped the caveat's object); निर्यात is govt-Hindi for export |
| 1 पुष्ट कार्ड में हाज़िरी पत्रक से अधिक घंटे हैं। | 1 पुष्ट कार्ड में उपस्थिति पत्रक से अधिक घंटे हैं। | 'हाज़िरी पत्रक' vs 'उपस्थिति पत्रक' (console): one term for attendance sheet |
| {n} पुष्ट कार्ड में हाज़िरी पत्रक से अधिक घंटे हैं। | {n} पुष्ट कार्ड में उपस्थिति पत्रक से अधिक घंटे हैं। | Same |
| माय भारत से कोई जुड़ाव, ज़मीनी उपयोग, सरकारी प्रमाणपत्र या वास्तविक स्वयंसेवक रिकॉर्ड नहीं है। नाम छिपाने और भूमिका पहचानने की स्वतंत्र कठिन जाँच बाकी है। | माय भारत के साथ कोई इंटीग्रेशन, ज़मीनी उपयोग, सरकारी प्रमाणपत्र या वास्तविक स्वयंसेवक रिकॉर्ड नहीं है। नाम छिपाने और भूमिका पहचानने की और कड़ी, स्वतंत्र जाँच अभी बाकी है। | 'integration' was जुड़ाव here and एकीकरण in the FAQ; one term (इंटीग्रेशन); 'harder, independent testing' was garbled |
| अभी कोई एकीकरण नहीं है। | अभी कोई इंटीग्रेशन नहीं है। | Same concept, same term (इंटीग्रेशन); एकीकरण is Sanskritised |

### Story.tsx (story / home)

| Old | New | Why |
|---|---|---|
| राष्ट्रीय मंच बड़े स्तर पर रुचि लाते हैं: MY Bharat पर 2.22+ करोड़ युवा पंजीकृत हैं (PIB, 05 जुलाई 2026)। | राष्ट्रीय मंच बड़े स्तर पर रुचि लाते हैं: माय भारत पर 2.22+ करोड़ युवा पंजीकृत हैं (पीआईबी, 05 जुलाई 2026)। | Brand/source names written one way in Hindi prose (माय भारत, पीआईबी as in i18n) |
| optedIn: 'लोगों ने इस अभियान में रुचि दिखाई' | optedIn: 'लोगों ने इस अभियान में रुचि जताई' | 'रुचि जताना' is the term used for opt-in everywhere else |
| 16–17 वर्ष वालों के लिए अभिभावक अनुमति और निष्पक्षता देखता है। | 16–17 वर्ष वालों के लिए अभिभावक की सहमति और निष्पक्षता देखता है। | Guardian consent = सहमति (अनुमति is used for the agent mandate) |
| केवल वही लोग जिन्होंने रुचि दिखाई। | केवल वही लोग जिन्होंने रुचि जताई। | Same opt-in term |
| ज़रूरी भूमिकाओं के लिए सही कौशल वाला विकल्प तैयार है। | ज़रूरी भूमिकाओं के लिए सही कौशल वाला वैकल्पिक सदस्य तैयार है। | 'विकल्प' meant both 'option' and 'standby person'; standby is a person |
| standby: 'विकल्प', covers: | standby: 'वैकल्पिक सदस्य', covers: | Same; also matches the console label |
| verdictP: 'हर ज़रूरी भूमिका भरी है और उसका विकल्प भी है।', verdictNo: 'कुछ भूमिकाओं का अभी विकल्प नहीं है।' | verdictP: 'हर ज़रूरी भूमिका भरी है और उसके लिए वैकल्पिक सदस्य भी है।', verdictNo: 'कुछ भूमिकाओं के लिए अभी कोई वैकल्पिक सदस्य नहीं है।' | Standby term; clearer grammar |
| विकल्प आगे आता है — और अगर इससे कोई कमज़ोर कड़ी बनती है, तो वह साफ़ बताता है। | वैकल्पिक सदस्य आगे आता है — और अगर इससे कोई कमज़ोर कड़ी बनती है, तो वह साफ़ बताता है। | Standby term |
| होस्ट के नोट्स से योगदान कार्ड का मसौदा बनता है। | होस्ट के नोट से योगदान कार्ड का मसौदा बनता है। | 'नोट' as in the console (होस्ट के नोट) |
| शुरू करने के लिए कंसोल में कोई कार्ड पक्का करें। | शुरू करने के लिए कंसोल में कोई कार्ड पुष्ट करें। | 'confirm' is पुष्टि/पुष्ट everywhere (पक्का retired) |
| synthetic: 'काल्पनिक डेटा · MY Bharat या किसी सरकारी संस्था से संबद्ध नहीं' | synthetic: 'काल्पनिक डेटा · माय भारत या किसी सरकारी संस्था से संबद्ध नहीं' | Brand name in Hindi prose, same as the notice bar |
| काल्पनिक डेटा · माय भारत या किसी सरकारी संस्था से संबद्ध नहीं', | काल्पनिक डेटा · माय भारत या किसी सरकारी संस्था से संबद्ध नहीं', cardFlag: 'दावा 8 घंटे · दर्ज 5 घंटे', cardTag: 'मसौदा · AI', ringAria: 'घेरे पर टीम', chaptersAria: 'कहानी के अध्याय', | Story card demo ('8 h claimed · 5 h recorded', 'Draft · AI') and two screen-reader labels were English on the Hindi page |

### Profile.tsx (profile, resume, passport)

| Old | New | Why |
|---|---|---|
| होस्ट से पक्की हुई स्वयंसेवा आपका सत्यापित रिकॉर्ड | होस्ट से पुष्ट हुई स्वयंसेवा आपका सत्यापित रिकॉर्ड | confirm = पुष्टि/पुष्ट (पक्का retired); English: confirmed by a host |
| किसी अभियान में जुड़ें; होस्ट के पक्का करते ही वह यहाँ दिखेगा। | किसी अभियान में जुड़ें; जैसे ही होस्ट आपके काम की पुष्टि करेगा, वह यहाँ दिखेगा। | Same term; the sentence now says whose work appears |
| host: 'होस्ट: स्वयंसेवा घंटे पक्के करें' | host: 'होस्ट: स्वयंसेवा घंटे पुष्ट करें' | Same term |
| hostHint: 'घंटे पक्के करने के लिए ऊपर भूमिका को होस्ट करें (डेमो भूमिका, प्रमाणीकरण नहीं)।' | hostHint: 'घंटे पुष्ट करने के लिए ऊपर भूमिका बदलकर होस्ट चुनें (डेमो भूमिका, लॉगिन नहीं)।' | 'भूमिका को होस्ट करें' is nonsense ('to host the role'); English: switch the role to Host. 'लॉगिन नहीं' as in the role switch |
| hostOnly: 'भूमिका अनुकरण: | hostOnly: 'भूमिका सिमुलेशन: | One term for simulation |
| confirm: 'घंटे पक्के करें' | confirm: 'घंटे पुष्ट करें' | Same term |
| 'पासपोर्ट सत्यापन पृष्ठ खोलने वाला QR कोड' | 'पासपोर्ट सत्यापन पेज खोलने वाला QR कोड' | पेज (404 page and shell say पेज), not पृष्ठ |

### Pathway.tsx

| Old | New | Why |
|---|---|---|
| होस्ट से घंटे पक्के कराएँ | होस्ट से घंटे पुष्ट करवाएँ | Same term (पुष्ट) |
| start: 'आरंभ' | start: 'शुरू' | Plain Hindi (आरंभ is formal) |
| deadline: 'अंतिम तिथि' | deadline: 'आवेदन की आख़िरी तारीख' | English is 'Apply by'; the label did not say what the date is for |
| locked: 'बंद', unlock: 'कैसे खोलें' | locked: 'लॉक', unlock: 'कैसे अनलॉक करें' | 'बंद' = closed/shut (for everyone); the English says Locked, i.e. not yet unlocked for you. This is the beat 'Locked is never hidden' |

### pathwayShared.tsx (pathway cards)

| Old | New | Why |
|---|---|---|
| schedule: 'आरंभ तिथि', location: 'स्थान', verified: 'सत्यापित रिकॉर्ड' } | schedule: 'शुरू होने की तारीख', location: 'स्थान', verified: 'सत्यापित रिकॉर्ड' } | Plain Hindi; English 'start date' |
| const range = pay.amount_min && pay.amount_min !== pay.amount_max ? `Rs ${pay.amount_min.toLocaleString('en-IN')} to ${pay.amount_max.toLocaleString('en-IN')}` : `Rs ${pay.amount_max.toLocaleString('en-IN')}` | const range = pay.amount_min && pay.amount_min !== pay.amount_max ? (hi ? `रु ${pay.amount_min.toLocaleString('en-IN')} से ${pay.amount_max.toLocaleString('en-IN')}` : `Rs ${pay.amount_min.toLocaleString('en-IN')} to ${pay.amount_max.toLocaleString('en-IN')}`) : `${hi ? 'रु' : 'Rs'} ${pay.amount_max.toLocaleString('en-IN')}` | Pay line on every pathway card read "Rs 5,000 to 8,000" in English inside the Hindi page; now रु ... से ...; the amounts and the English line are unchanged |

### whatifLogic.ts (what-if)

| Old | New | Why |
|---|---|---|
| schedule: 'आरंभ तिथि', location: 'स्थान', interests: 'रुचि' | schedule: 'शुरू होने की तारीख', location: 'स्थान', interests: 'रुचि' | Same as pathway part label (one term in both places) |
| हम आपकी प्रोफ़ाइल की प्रति पर वही मेल | हम आपकी प्रोफ़ाइल की कॉपी पर वही मेल | 'प्रति' is formal; कॉपी is used in the console (कॉपी करें) |
| घंटे तभी गिने जाते हैं जब होस्ट उन्हें पक्का करे। | घंटे तभी गिने जाते हैं जब होस्ट उनकी पुष्टि कर दे। | Same term (पुष्टि) |
| wasLocked: 'अभी बंद' | wasLocked: 'अभी लॉक' | Locked = लॉक (see pathway) |
| अभी प्लैटफ़ॉर्म पर कोई निःशुल्क | अभी प्लेटफ़ॉर्म पर कोई निःशुल्क | Spelling: प्लेटफ़ॉर्म |

### Trust.tsx (held postings)

| Old | New | Why |
|---|---|---|
| रोक एक विराम है, फ़ैसला नहीं। लिखित निष्कर्ष के साथ रोक हटाएँ। | रोक एक विराम है ताकि कोई व्यक्ति जाँच सके; यह फ़ैसला नहीं है। लिखित समाधान-टिप्पणी के साथ रोक हटाएँ। | English: 'a pause for a person to check, not a verdict'; the Hindi dropped 'for a person to check'. 'निष्कर्ष' (conclusion) overstated a 'resolution note' |
| only: 'यह स्क्रीन आयोजक भूमिका के लिए है (डेमो भूमिका, प्रमाणीकरण नहीं)।' | only: 'यह स्क्रीन आयोजक भूमिका के लिए है (डेमो भूमिका, लॉगिन नहीं)।' | One phrase for 'not authentication' (लॉगिन नहीं), as in the role switch |
| 'पोस्टिंग का पाठ आम नौकरी और इंटर्नशिप ठगी जैसा दिखने से अपने-आप रोकी गई। युवाओं को सिर्फ़ ताला दिखता है। जाँचें, फिर लिखित टिप्पणी के साथ रोक हटाएँ।' | 'पोस्टिंग का टेक्स्ट नौकरी और इंटर्नशिप की आम ठगी से मिलता-जुलता है, इसलिए अपने-आप रोकी गई। युवाओं को सिर्फ़ ताला दिखता है। जाँचें, फिर लिखित टिप्पणी के साथ रोक हटाएँ।' | Garbled grammar ('ठगी जैसा दिखने से'); meaning kept: text matches common scams, so auto-held |
| resolution: 'निष्कर्ष (ज़रूरी)' | resolution: 'समाधान की टिप्पणी (ज़रूरी)' | English: 'Resolution note (required)' |
| since: 'रोक की शुरुआत' | since: 'रोक कब से' | English: 'held since' |
| synthetic: 'काल्पनिक डेमो डेटा · MY Bharat या | synthetic: 'काल्पनिक डेमो डेटा · माय भारत या | Brand name in Hindi prose |
| hi: 'पहले सहेजा AI उत्तर' | hi: 'पहले सहेजा गया AI उत्तर' | Grammar; matches 'AI मॉडल का पहले सहेजा गया उत्तर' |

### Agent.tsx (mandate, run overnight, truth gate, withdraw)

| Old | New | Why |
|---|---|---|
| एजेंट क्षेत्रों पर शोध करता है (आप पर नहीं), सच्चे आवेदन बनाता है | एजेंट क्षेत्रों की रिसर्च करता है (आपके बारे में नहीं), सच्चे आवेदन बनाता है | 'शोध ... (आप पर नहीं)' is formal and ambiguous; the English says it researches fields, never you |
| types: 'किन पर कार्य कर सकता है' | types: 'किन तरह के अवसरों पर काम कर सकता है' | Incomplete sentence ('किन पर'); English: what it may act on |
| permAdult: '18 और अधिक' | permAdult: '18 या उससे ज़्यादा' | Plain Hindi |
| auto: 'स्वचालित' | auto: 'अपने-आप' | Matches the heading above it (क्या अपने-आप होगा) |
| research: 'काम 1: अपने क्षेत्र पर शोध', researchSub: 'लक्षित क्षेत्र की भूमिकाओं और कौशल के बारे में पढ़ता है। आप पर कभी खोज नहीं करता।', researchBtn: 'मेरे क्षेत्र पर शोध करें', researching: 'शोध हो रहा है…' | research: 'काम 1: अपने क्षेत्र की रिसर्च', researchSub: 'लक्षित क्षेत्र की भूमिकाओं और कौशल के बारे में पढ़ता है। आपके बारे में कभी कुछ नहीं खोजता।', researchBtn: 'मेरे क्षेत्र की रिसर्च करें', researching: 'रिसर्च हो रही है…' | Everyday word (रिसर्च); 'आप पर कभी खोज नहीं करता' is ambiguous, now: never searches for you as a person |
| gaps: 'कौशल अंतर' | gaps: 'कौशल की कमी' | Plain Hindi for 'skill gaps' |
| runSub: 'एजेंट के रात में काम करने का अनुकरण। नीचे की घड़ी नकली है।', simLabel: 'अनुकरणित घड़ी', simNight: 'अनुकरणित रात', simSends: 'एजेंट भेजता है', simTag: 'अनुकरणित', logAt: 'लॉग का समय (असली)' | runSub: 'एजेंट के रात में काम करने का सिमुलेशन। नीचे की घड़ी असली नहीं, सिमुलेटेड है।', simLabel: 'सिमुलेटेड घड़ी', simNight: 'सिमुलेटेड रात', simSends: 'एजेंट भेजता है', simTag: 'सिमुलेटेड', logAt: 'लॉग दिखने का समय (असली)' | अनुकरण is formal and नकली ('fake') is stronger than 'simulated, not real'; one term for simulation; label said what the log time is |
| expires: 'अनुमति समाप्त', undo: 'पिछली रात पलटें' | expires: 'अनुमति खत्म होगी', undo: 'पिछली रात का सब कुछ वापस लें' | 'अनुमति समाप्त' read as already ended; 'Undo last night' = withdraw all of last night's actions |
| gate: 'सत्य-जाँच', pass: 'पास', held: 'रोका' | gate: 'सत्य-जाँच', pass: 'पास', held: 'रोका गया' | Grammar (HELD) |
| chipHint: 'पंक्ति के पीछे का सच्चा तथ्य देखने के लिए तथ्य-चिप पर जाएँ या चुनें।' | chipHint: 'पंक्ति के पीछे का सच्चा तथ्य देखने के लिए तथ्य-चिप पर माउस ले जाएँ या उसे चुनें।' | 'पर जाएँ' for 'hover' was wrong |
| aiLive: 'AI मॉडल ने शब्द बदले, सत्य-द्वार से जाँचा।', aiSaved: 'AI मॉडल का पहले सहेजा गया उत्तर, सत्य-द्वार से जाँचा।' | aiLive: 'AI मॉडल ने शब्द बदले, सत्य-जाँच से जाँचा गया।', aiSaved: 'AI मॉडल का पहले सहेजा गया उत्तर, सत्य-जाँच से जाँचा गया।' | Truth gate was both सत्य-जाँच and सत्य-द्वार; one term |

### PassportVerify.tsx (verify page)

| Old | New | Why |
|---|---|---|
| 'यह पृष्ठ सेवा पासपोर्ट का हस्ताक्षर जाँचता है। | 'यह पेज सेवा पासपोर्ट का हस्ताक्षर जाँचता है। | पेज, not पृष्ठ |

### voiceLogic.ts (profile: tell us about yourself)

| Old | New | Why |
|---|---|---|
| और "पक्का करें" दबाने तक कुछ सहेजा नहीं जाता। | और "पुष्टि करें" दबाने तक कुछ सहेजा नहीं जाता। | Button says Confirm; one term (पुष्टि) |
| confirm: 'पक्का करें और प्रोफ़ाइल में जोड़ें' | confirm: 'पुष्टि करें और प्रोफ़ाइल में जोड़ें' | Same |
| फिर पक्का कर सकते हैं।' | फिर पुष्टि कर सकते हैं।' | Same |
| डिब्बे | बॉक्स | 'डिब्बे' (tin/box) is an odd word for a text box; English says 'the box' |

### scamLogic.ts (+ backend twin)

| Old | New | Why |
|---|---|---|
| hi: 'रोक पर: SevaSetu इस पोस्टिंग | hi: 'रोक पर: सेवासेतु इस पोस्टिंग | Brand name in Hindi prose (frontend and backend constants must stay equal; isScamHold compares them) |

### backend/app/i18n.py (Hindi crew reasons and verdict lines on the console)

| Old | New | Why |
|---|---|---|
| f"नए स्वयंसेवक ({drives} पिछली ड्राइव)" | f"नए स्वयंसेवक ({drives} पिछले अभियान)" | 'ड्राइव' vs अभियान (drive) used on screen; 'पिछली ड्राइव' also wrong gender for the sense |
| f"अनुभवी ({drives} ड्राइव): नए साथियों का मार्गदर्शन कर सकते हैं" | f"अनुभवी ({drives} अभियान): नए साथियों का मार्गदर्शन कर सकते हैं" | Drive = अभियान |
| "स्टैंडबाय से पदोन्नत" | "वैकल्पिक सदस्य से आगे लाए गए" | 'पदोन्नत' means promoted in rank; English 'Promoted from standby' = moved up from the standby list |
| एक साथी के निकलने पर भरोसा {percent} है: हर भूमिका के लिए पर्याप्त स्टैंडबाय नहीं है। | एक साथी के न आने पर टीम सँभल पाने का अनुपात {percent} है: हर भूमिका के लिए पर्याप्त वैकल्पिक सदस्य नहीं हैं। | 'भरोसा' (trust) is not 'dropout robustness'; English: robustness is X: not enough standby people for every role |
| तैयार नहीं: इस ड्राइव को सुरक्षित चलाने के लिए | तैयार नहीं: इस अभियान को सुरक्षित चलाने के लिए | Drive = अभियान |
| कोई भी एक साथी निकल जाए तो भी कोई ज़रूरी जगह खाली नहीं रहेगी। | कोई भी एक साथी न आ पाए तो भी कोई ज़रूरी जगह खाली नहीं रहेगी। | 'निकल जाए' (leaves) vs न आ पाए (dropout) — one phrase for dropout |
| "एक स्टैंडबाय जोड़ें।" | "एक वैकल्पिक सदस्य जोड़ें।" | Standby = वैकल्पिक सदस्य |
| वह सिर्फ बायोडेटा और सत्यापित रिकॉर्ड | वह सिर्फ रिज़्यूमे और सत्यापित रिकॉर्ड | Resume is रिज़्यूमे on the profile page, not बायोडेटा |

### backend/app/portal/whatif.py

| Old | New | Why |
|---|---|---|
| खुलना = बंद पंक्ति का खुल जाना | खुलना = लॉक पंक्ति का खुल जाना | Locked = लॉक (was बंद) |

### App.tsx (notice bar, backend-down banner, role switch)

| Old | New | Why |
|---|---|---|
| <b className="mock-notice">MOCK · not live</b> | <b className="mock-notice">{lang === 'hi' ? 'नमूना मोड · असली नहीं' : 'MOCK · not live'}</b> | Notice-bar badge was English on the Hindi page |
| <b>The SevaSetu backend is not running or not reachable</b>, so drives, crews and numbers cannot load. Start it in a second terminal (see <code>TEAM-HANDOFF.md</code> or run <code>start.ps1</code> / <code>start.sh</code>), or <a href={`${location.pathname}?mock=1`}>open the site with built-in demo data</a>. | {lang === 'hi' ? <><b>सेवासेतु बैकएंड चालू नहीं है या उससे संपर्क नहीं हो पा रहा</b>, इसलिए अभियान, टीमें और आँकड़े लोड नहीं हो सकते। इसे दूसरे टर्मिनल में चालू करें (<code>TEAM-HANDOFF.md</code> देखें या <code>start.ps1</code> / <code>start.sh</code> चलाएँ), या <a href={`${location.pathname}?mock=1`}>बिल्ट-इन डेमो डेटा के साथ साइट खोलें</a>।</> : <><b>The SevaSetu backend is not running or not reachable</b>, so drives, crews and numbers cannot load. Start it in a second terminal (see <code>TEAM-HANDOFF.md</code> or run <code>start.ps1</code> / <code>start.sh</code>), or <a href={`${location.pathname}?mock=1`}>open the site with built-in demo data</a>.</>} | The red "cannot reach the backend" banner (run-sheet failure case) was English-only on the Hindi page; English text unchanged |
| <div className="loading-page">SevaSetu · Loading…</div> | <div className="loading-page">{lang === 'hi' ? 'सेवासेतु · लोड हो रहा है…' : 'SevaSetu · Loading…'}</div> | Page-load fallback was English on the Hindi page |
| <select aria-label="Demo role (simulation, not authentication)" | <select aria-label={lang === 'hi' ? 'डेमो भूमिका (सिमुलेशन, लॉगिन नहीं)' : 'Demo role (simulation, not authentication)'} | Screen-reader label of the role switch was English on the Hindi page |

Twins changed without a separate row (same text, same reason): `backend/app/portal/scamshield.py` HOLD_REASON_HI (must equal `scamLogic.ts` HOLD_REASON.hi, a test compares them), `frontend/src/guardianLogic.ts` (बायोडेटा to रिज़्यूमे), `backend/app/portal/whatif.py` second half of RULE_HI, the Story wiring for the new keys `cardFlag`, `cardTag`, `ringAria`, `chaptersAria` and `CH_HI` (Hindi chapter names for the dots), the English side of those keys (identical to the old hard-coded English), and tests that follow strings (`aiError.test.ts`, `e2e-friendly-offline.mjs`, `e2e-voice-profile.mjs`).

## Left alone on purpose

- **Numerals.** `formatNumber` renders Devanagari digits (a tested behaviour: 1234567 gives १२,३४,५६७) while prose strings carry Latin digits (500, 2.22+, 10). Mixed on one screen but changing it is logic and a decision for the team.
- **Sample briefs and task data** (`backend/app/data/synth.py`, `briefs.json`, the Hindi/Hinglish/English sample buttons): these are model input and the saved-answer replay is keyed on them; editing the wording would break the "saved answer" path.
- **LLM-written text** (contribution-card summaries, resume rewrites, interview coaching) and all prompts (`backend/app/llm/*`): out of scope by instruction; the app states they stay in the language the host or model wrote.
- **Proper nouns and technical tokens kept in Latin:** CP-SAT, API, QR, ATS, PDF, CSV, GPU, WhatsApp, Excel/Python (skill names are handled by the backend table), district and block names.
- **English-only pages not on the stage path:** the public drive summary page (`/drive/:key`), the Volunteer view, the District view. They have no Hindi at all; not translated in this pass.
- **Bilingual English-mode badge** `READY · तैयार` in Story: intentional, English mode only.
- **छद्म नाम, स्थायी अनुमति, अनुकूलित रिज़्यूमे, सत्यापित, फैसला/निर्णय:** understood and consistent; left as is. फैसला is the verdict, निर्णय the decision.
- **हिन्दी vs हिंदी:** the language switch and Hindi UI use हिन्दी (tests click on it); backend labels use हिंदी. Not unified because a test targets the button name.
- **Interview practice, teams, schemes, guardian view, applicants, youth** screens: not on the stage path; only the two shared strings (रिज़्यूमे in the guardian text) were touched.
- **Dates:** month names come from the browser (hi-IN Intl) and are tested.

## For a native speaker to double-check

- लॉक / अनलॉक for "locked / unlock" (chosen over बंद because बंद means closed for everyone).
- सिमुलेशन / सिमुलेटेड (Agent screen and role switch): alternative is नकली/आज़माइशी.
- "अनुपस्थिति आज़माएँ" on the Simulate dropout button.
- "वैकल्पिक सदस्य से आगे लाए गए" for "Promoted from standby" (backend reason line).
- "टीम सँभल पाने का अनुपात" for dropout robustness in the NOT READY verdict line.
- "प्रॉक्सी माप" and "समाधान की टिप्पणी" (resolution note).
- रिसर्च instead of शोध on the Agent screen.
- Hindi chapter names on the Story dots (परिचय, रुचि, विवरण, टीम, वैकल्पिक सदस्य, फैसला, कमी, अनुपस्थिति, प्रमाण, नतीजे, ज़िले, आज़माएँ).
- The new Hindi backend-down banner and the "नमूना मोड · असली नहीं" badge.
- Agent consent paragraph uses देता/देती and सकता/सकती (kept; inclusive of both genders).

## Tests

- tsc `-b --noEmit`: clean.
- vitest: 24 files, 216/216 tests passed.
- backend pytest (test_i18n, test_portal_guardian, test_scamshield, test_scam_ai, test_whatif): 146 passed.
- e2e (own ports, under the shared lock): e2e-projector 80 screens passed; e2e-friendly-errors, e2e-friendly-offline, e2e-role-404 all checks passed; e2e-offline-drill passed (2 scenarios x 39 steps, 0 broken); e2e-voice-profile 10 steps; e2e-whatif 8 steps; e2e-scam-shield 6 steps; e2e-story-nowebgl 2 cases.
- Not run: e2e-borrow-trust needs a manually started API + vite (BASE_URL) and cannot self-host; it asserts only the Hindi trust-strip text, which was not changed.

## 6 Dec pass

Branch `fix/hindi-copy-6dec`. String-only Hindi fixes, plus routing four English-only share/District verdict strings through i18n (new keys `verdictNotComputed`, `shareStale`, `shareCurrent`; English output byte-identical). Terms follow the glossary above (सॉल्वर for the solver, रुचि जताना, वैकल्पिक सदस्य, AI in Latin). **Shubh still has to do the native-speaker check on every string below.**

| Where | Old | New |
|---|---|---|
| i18n.ts `cachedNow` | AI मॉडल का उत्तर (अभी कुछ देर पहले बना, दोबारा इस्तेमाल) | AI मॉडल का उत्तर (कुछ क्षण पहले बना, दोबारा इस्तेमाल हुआ) |
| i18n.ts `verdictUndecidedText` | योजना को टीम ढूँढने से पहले समय खत्म हो गया। यह "तैयार नहीं" का फैसला नहीं है। स्वयंसेवकों का दायरा घटाएँ या फिर कोशिश करें। | सॉल्वर का समय टीम ढूँढने से पहले ही ख़त्म हो गया। यह "तैयार नहीं" का फ़ैसला नहीं है। स्वयंसेवकों का दायरा घटाएँ या दोबारा कोशिश करें। |
| backend i18n.py undecided explanation | ...योजना समय-सीमा पर रुक गई और कोई टीम नहीं बना पाई। ... रुचि दिखाने वाले) या फिर कोशिश करें। | ...सॉल्वर समय-सीमा पर रुक गया और कोई टीम नहीं बना पाई। ... रुचि जताने वाले) या दोबारा कोशिश करें। (also फैसला to फ़ैसला) |
| backend i18n.py `_TIER3_TIMEOUT_NOTE_HI` | योजना को मेल और निष्पक्षता सुधारने का समय नहीं मिला; यह समय में मिली सबसे अच्छी टीम है, सबसे उत्तम सिद्ध नहीं। | सॉल्वर को मेल और निष्पक्षता सुधारने का पूरा समय नहीं मिला; यह समय में मिली सबसे अच्छी टीम है, इष्टतम साबित नहीं हुई। |
| i18n.ts `aiModeReplay` | AI: सिर्फ़ सहेजे उत्तर (रीप्ले मोड) | AI: सिर्फ़ सहेजे गए उत्तर (रीप्ले मोड) |
| i18n.ts `aiModeLive` | AI: मॉडल जवाब दे तो लाइव | AI: मॉडल के उत्तर देने पर लाइव |
| nukta: i18n.ts `principles`, Story.tsx `verdictK` and chapter name | फैसला | फ़ैसला |
| nukta: Guardian.tsx, guardianLogic.ts (3), backend i18n.py (3: guardian mandate lines, `check_rules`) | सिर्फ | सिर्फ़ |
| verdictView.tsx ShareVerdict/DriveVerdict (Hindi view only) | READY / NOT READY / Not computed / Stale plan · recompute before sharing / Snapshot is current | तैयार / तैयार नहीं / गणना नहीं हुई / पुरानी योजना · साझा करने से पहले दोबारा चलाएँ / स्नैपशॉट ताज़ा है |
| Profile.tsx + PassportVerify.tsx `noHours` | होस्ट से पुष्ट घंटे अभी नहीं | अभी कोई होस्ट-पुष्ट घंटे नहीं |
| interviewLogic.ts | एआई | AI |
| schemes.json (3 strings) | जिला | ज़िला |
| Applicants.tsx | छद्मनाम | छद्म नाम |
| teamsLogic.ts | पक्की कर दी | पुष्ट कर दी |
| impactStandby / impactWhy_standby | स्टैंडबाय | already वैकल्पिक सदस्य on main; no change needed |

Tests updated: backend/tests/solver/test_solver_unknown.py (tier-3 note prefix), frontend/scripts/e2e-guardian-view.mjs (सिर्फ़ सुझाव देता है). New vitest cases in frontend/src/verdictView.test.tsx for the Hindi view and exact English output.
