// Generate an accessibility statement per EU Implementing Decision 2018/1523.
//
// Output is a Markdown document with one section per Traficom form field, in
// Finnish (or English). The user reviews and pastes each section into the
// corresponding form field at:
// https://eservices.traficom.fi/ContactForms/form/saavutettavuusseloste-tyokalu
//
// Best-practice findings (axe `region` etc.) are intentionally *omitted* from
// the seloste — they aren't WCAG non-compliances and don't belong in a legal
// statement. They remain in `report.md` for the maintainer's reference.

import { getCriterionMeta } from './unify.js'

export function renderSeloste({
  unified,
  serviceName,
  serviceUrl,
  serviceProvider,
  contactEmail,
  contactName,
  language = 'fi',
  preparationMethod = 'self-assessment-with-tooling',
  evaluationDate = formatDateLocal(new Date(), 'fi'),
  publicationDate = formatDateLocal(new Date(), 'fi'),
  remediationStarted = false, // toggle if remediation work is actually in progress
  forceComplianceStatus = null, // 'fully-compliant' | 'partially-compliant' | 'non-compliant'
}) {
  const t = STRINGS[language] || STRINGS.fi
  // Only WCAG-mapped findings count toward the seloste. Best-practice rules
  // (e.g. axe `region`) are not WCAG SCs and don't belong in a legal statement.
  // Also drop AAA findings: the EU directive and Finnish law (306/2019) only
  // require A and AA conformance. Listing AAA non-compliances overstates legal
  // scope and is not standard practice for selosteet.
  const wcagFailedFindings = unified.findings.filter((f) => {
    if (f.outcome !== 'failed' || !f.primaryWcag) return false
    const meta = getCriterionMeta(f.primaryWcag)
    return meta?.level !== 'AAA'
  })

  // Real-world Finnish public-sector practice: almost every site self-classifies
  // as "partially compliant" rather than "non-compliant", which is reserved for
  // catastrophic failure. Only auto-fully-compliant if zero WCAG failures.
  const complianceStatus =
    forceComplianceStatus ||
    (wcagFailedFindings.length === 0 ? 'fully-compliant' : 'partially-compliant')

  // Format dates the way Finnish documents expect.
  const fmtDate = (d) => formatDateLocal(d, language)
  const evalDate = isoToLocal(evaluationDate, language) || fmtDate(new Date())
  const pubDate = isoToLocal(publicationDate, language) || fmtDate(new Date())

  const lines = []
  lines.push(`# ${t.title}`)
  lines.push('')
  lines.push(t.intro)
  lines.push('')
  lines.push('---')
  lines.push('')

  lines.push(`## ${t.fields.serviceIdentification}`)
  lines.push('')
  lines.push(`**${t.labels.serviceName}:** ${serviceName || `[${t.placeholders.serviceName}]`}`)
  lines.push(`**${t.labels.serviceUrl}:** ${serviceUrl || `[${t.placeholders.serviceUrl}]`}`)
  lines.push(
    `**${t.labels.serviceProvider}:** ${serviceProvider || `[${t.placeholders.serviceProvider}]`}`,
  )
  lines.push('')

  lines.push(`## ${t.fields.complianceStatus}`)
  lines.push('')
  lines.push(`**${t.complianceStatuses[complianceStatus]}**`)
  lines.push('')
  lines.push(
    t.complianceExplanations[complianceStatus][remediationStarted ? 'remediationStarted' : 'default'],
  )
  lines.push('')

  lines.push(`## ${t.fields.nonCompliantContent}`)
  lines.push('')
  if (wcagFailedFindings.length === 0) {
    lines.push(t.noNonCompliantContent)
    lines.push('')
  } else {
    lines.push(t.nonCompliantIntro)
    lines.push('')
    const grouped = groupByCriterion(wcagFailedFindings)
    // Sort criteria numerically (1.1.1, 1.2.1, ...) for predictable output.
    const sortedScIds = Object.keys(grouped).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    )
    for (const scId of sortedScIds) {
      const list = grouped[scId]
      const meta = getCriterionMeta(scId)
      const fiName = meta?.name_fi || meta?.name || scId
      const headingName = language === 'fi' ? fiName : (meta?.name || scId)
      lines.push(`### WCAG ${scId} ${headingName} (${t.levelLabel} ${meta?.level || 'A'})`)
      lines.push('')
      lines.push(`**${t.labels.affectedCount}:** ${list.length}`)
      lines.push('')
      lines.push(`**${t.labels.issueDescription}:**`)
      lines.push('')
      lines.push(describeCriterion(scId, list, language))
      lines.push('')
    }
  }

  lines.push(`## ${t.fields.disproportionateBurden}`)
  lines.push('')
  lines.push(t.placeholders.disproportionateBurden)
  lines.push('')

  lines.push(`## ${t.fields.outOfScope}`)
  lines.push('')
  lines.push(t.placeholders.outOfScope)
  lines.push('')

  lines.push(`## ${t.fields.preparationMethod}`)
  lines.push('')
  lines.push(t.preparationMethods[preparationMethod] || t.preparationMethods['self-assessment'])
  lines.push('')
  lines.push(`**${t.labels.evaluationDate}:** ${evalDate}`)
  lines.push(`**${t.labels.publicationDate}:** ${pubDate}`)
  lines.push(`**${t.labels.lastReviewed}:** ${pubDate}`)
  lines.push('')

  lines.push(`## ${t.fields.feedback}`)
  lines.push('')
  lines.push(t.feedbackText)
  lines.push('')
  lines.push(
    `**${t.labels.contactEmail}:** ${contactEmail || `[${t.placeholders.contactEmail}]`}`,
  )
  if (contactName) lines.push(`**${t.labels.contactName}:** ${contactName}`)
  lines.push('')
  lines.push(t.responseTimeText)
  lines.push('')

  lines.push(`## ${t.fields.enforcementProcedure}`)
  lines.push('')
  lines.push(t.enforcementText)
  lines.push('')
  lines.push(t.supervisoryAuthority)
  lines.push('')

  lines.push('---')
  lines.push('')
  lines.push(t.footer.replace('{count}', wcagFailedFindings.length))
  return lines.join('\n')
}

function groupByCriterion(findings) {
  const groups = {}
  for (const f of findings) {
    const sc = f.primaryWcag
    if (!sc) continue // skip unmapped — best-practice rules don't go in the seloste
    if (!groups[sc]) groups[sc] = []
    groups[sc].push(f)
  }
  return groups
}

// Per-criterion description of what the failure means in user terms.
// The count is shown separately above each section, so the description text
// is intentionally count-free — this avoids Finnish singular/plural agreement
// issues (`1 X, joissa Y` is ungrammatical when there's only one).
function describeCriterion(scId, findings, language) {
  const desc = language === 'fi' ? CRITERION_DESCRIPTIONS_FI[scId] : CRITERION_DESCRIPTIONS_EN[scId]
  if (desc) return desc

  const meta = getCriterionMeta(scId)
  const name = language === 'fi' ? meta?.name_fi || meta?.name : meta?.name
  const level = meta?.level || 'A'
  if (language === 'fi') {
    const levelText =
      level === 'A' ? 'pakollista' : level === 'AA' ? 'pakollista (taso AA)' : 'lisätason (AAA)'
    return `Palvelussa on kohtia, joissa ei täyty WCAG 2.2 -kriteeri ${scId} (${name}, taso ${level}). Tämä koskee ${levelText} saavutettavuusvaatimusta. Korjaamme havaitut puutteet kohtuullisessa ajassa.`
  }
  return `Some elements on the service do not meet WCAG 2.2 success criterion ${scId} (${name}, Level ${level}). We will address these within a reasonable timeframe.`
}

const CRITERION_DESCRIPTIONS_FI = {
  '1.1.1':
    'Palvelussa on kuvia tai muita ei-tekstuaalisia elementtejä, joilta puuttuu tekstivastine tai joiden tekstivastine ei kuvaa elementin tarkoitusta. Korjaamme puutteet lisäämällä asianmukaiset alt-tekstit.',
  '1.3.1':
    'Palvelussa on kohtia, joissa sisällön rakenne tai suhteet (esim. otsikkohierarkia, listat, taulukot, lomakkeiden ja niiden nimilappujen yhteys) eivät välity ohjelmallisesti apuvälineille. Korjaamme rakenteen oikein semanttiseksi.',
  '1.4.3':
    'Palvelussa on elementtejä, joissa tekstin ja taustan välinen kontrasti ei ole riittävä (vähintään 4,5:1 normaalitekstille ja 3:1 suurelle tekstille). Korjaamme värivalinnat saavutettavuusvaatimusten mukaisiksi.',
  '1.4.4':
    'Palvelussa on kohtia, joissa tekstin koon kasvattaminen 200 prosenttiin aiheuttaa sisällön katoamista, päällekkäisyyksiä tai vaakasuuntaista vierittämistä. Korjaamme responsiivisen toiminnan.',
  '1.4.5':
    'Palvelussa on kuvia, joissa olisi voitu käyttää oikeaa tekstiä kuvan sijaan. Tarkistamme ja korvaamme tekstikuvat oikealla tekstillä silloin kun se on mahdollista.',
  '1.4.10':
    'Palvelussa on kohtia, jotka eivät sovitu 320 CSS-kuvapisteen leveydelle ilman vaakasuuntaista vierittämistä (vastaa 400 % zoomia 1280 px näytöllä). Korjaamme responsiivisen sovittamisen.',
  '1.4.11':
    'Palvelussa on käyttöliittymäkomponentteja tai graafisia elementtejä, joiden kontrasti suhteessa ympäröivään väriin on alle 3:1. Korjaamme värivalinnat.',
  '1.4.13':
    'Palvelussa on osoittimen kohdistuksessa tai kohdennuksessa avautuvaa sisältöä, jota ei voi sulkea, joka katoaa pois osoittimen alta tai joka katoaa ennen kuin käyttäjä on ehtinyt lukea sen. Korjaamme käyttäytymisen.',
  '2.1.1':
    'Palvelussa on toimintoja, joita ei voi käyttää pelkällä näppäimistöllä. Korjaamme toiminnot näppäimistöyhteensopiviksi.',
  '2.4.1':
    'Palvelussa ei ole tunnistettavaa "Siirry sisältöön" -ohituslinkkiä, joten näppäimistöä tai apuvälinettä käyttävien on käytävä läpi koko sivun yläosa jokaisella sivulla. Lisäämme ohituslinkin.',
  '2.4.2':
    'Palvelussa on sivuja ilman kuvaavaa otsikkoa. Lisäämme jokaiselle sivulle yksilöivän title-elementin.',
  '2.4.3':
    'Palvelussa on kohtia, joissa kohdistusjärjestys ei vastaa sisällön merkityksellistä järjestystä. Korjaamme tab-järjestyksen.',
  '2.4.4':
    'Palvelussa on linkkejä, joiden tarkoitus ei välity linkkitekstistä tai sen kontekstista (esim. "Lue lisää", "Klikkaa tästä", tyhjät linkit). Korjaamme linkkitekstit kuvaaviksi.',
  '2.4.6':
    'Palvelussa on otsikoita tai nimilappuja, jotka eivät kuvaa aihetta tai tarkoitusta. Korjaamme otsikointia ja nimilappuja.',
  '2.4.7':
    'Palvelussa on interaktiivisia elementtejä, joissa näppäimistökohdistus ei näy visuaalisesti tai sen näkyvyys on poistettu. Palautamme tai vahvistamme näkyvän kohdistuksen.',
  '2.5.3':
    'Palvelussa on käyttöliittymäkomponentteja, joiden saavutettava nimi ei sisällä komponentissa näkyvää tekstiä. Korjaamme aria-label- ja näkyvät tekstit yhdenmukaisiksi.',
  '2.5.7':
    'Palvelussa on toimintoja, jotka edellyttävät vetoliikettä eivätkä tarjoa yksinkertaista vaihtoehtoa (esim. napautusta tai painamista). Lisäämme vaihtoehtoisen tavan.',
  '2.5.8':
    'Palvelussa on kosketus- tai napsautuskohteita, joiden koko on alle 24 × 24 CSS-kuvapistettä. Suurennamme kohteet vähimmäiskokoon (WCAG 2.2:n uusi vaatimus).',
  '3.1.1':
    'Palvelussa on kohtia, joissa sivun pääkielen tunniste puuttuu tai on virheellinen (html lang -attribuutti). Korjaamme kieliattribuutin.',
  '3.1.2':
    'Palvelussa on kohtia, joissa muunkielisen tekstinpätkän kielitunniste puuttuu (lang-attribuutti). Korjaamme kielimerkinnät.',
  '3.2.6':
    'Palvelussa on kohtia, joissa yhteydenotto- tai tukimekanismi (yhteystiedot, palauteohjeet, palaa-tuki, automaattiapuri) ei ilmene yhdenmukaisesti samassa paikassa eri sivuilla. Korjaamme yhdenmukaisuuden (WCAG 2.2:n uusi vaatimus).',
  '3.3.1':
    'Palvelussa on lomakekomponentteja, joissa virheellisesti syötettyä tietoa ei tunnisteta tai virhettä ei kerrota käyttäjälle tekstinä. Korjaamme virheviestit.',
  '3.3.2':
    'Palvelussa on lomakekenttiä, joista puuttuu nimilappu tai ohje. Lisäämme nimilaput ja tarvittavat ohjeet.',
  '3.3.7':
    'Palvelussa on kohtia, joissa käyttäjältä pyydetään samaa tietoa toistuvasti samassa prosessissa. Vähennämme toistuvaa syöttämistä (WCAG 2.2:n uusi vaatimus).',
  '3.3.8':
    'Palvelussa on todentamisvaiheita, jotka edellyttävät kognitiivisen toimintatestin (esim. CAPTCHA, ulkoa muistettava salasana ilman vaihtoehtoa). Korjaamme todentamisen vaihtoehdot (WCAG 2.2:n uusi vaatimus).',
  '4.1.2':
    'Palvelussa on käyttöliittymäelementtejä (lomakekenttiä, painikkeita, linkkejä tms.), joiden nimi, rooli tai arvo ei välity ohjelmallisesti apuvälineille. Korjaamme semantiikan ja ARIA-määritykset.',
  '4.1.3':
    'Palvelussa on tilaviestejä, jotka eivät välity apuvälineille ilman, että käyttäjän kohdistus siirtyy. Korjaamme tilaviestien ohjelmallisen ilmoittamisen.',
}

const CRITERION_DESCRIPTIONS_EN = {
  '1.1.1':
    'Some images or other non-text elements lack a text alternative, or have one that does not describe the element\'s purpose. We will add appropriate alt text.',
  '1.4.3':
    'Some text elements have insufficient contrast against their background (minimum 4.5:1 for normal text and 3:1 for large text). We will adjust the colors to meet the requirement.',
  '2.4.1':
    'The service does not provide a recognizable skip-to-content link, requiring keyboard and assistive technology users to traverse the entire page header on every page. We will add a skip link.',
  '2.4.4':
    'Some links lack discernible text or context that conveys their purpose (e.g. "Read more", "Click here", empty links). We will rewrite the link texts to be descriptive.',
  '2.4.7':
    'Some interactive elements have no visible focus indicator, or their default focus styling has been removed. We will restore or strengthen the visible focus.',
  '2.5.8':
    'Some touch or click targets are smaller than 24×24 CSS pixels. We will enlarge them to meet the WCAG 2.2 minimum target size requirement.',
  '4.1.2':
    'Some interface elements (form fields, buttons, links, etc.) do not expose their name, role, or value programmatically to assistive technologies. We will fix the semantics and ARIA attributes.',
}

function isoToLocal(value, language) {
  if (!value) return null
  // already-formatted Finnish "7.5.2026" — leave alone
  if (language === 'fi' && /^\d{1,2}\.\d{1,2}\.\d{4}$/.test(value)) return value
  if (language === 'en' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  // ISO yyyy-mm-dd → local
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return value
  if (language === 'fi') return `${parseInt(m[3], 10)}.${parseInt(m[2], 10)}.${m[1]}`
  return value
}

function formatDateLocal(d, language) {
  const day = d.getDate()
  const month = d.getMonth() + 1
  const year = d.getFullYear()
  if (language === 'fi') return `${day}.${month}.${year}`
  return d.toISOString().slice(0, 10)
}

const STRINGS = {
  fi: {
    title: 'Saavutettavuusseloste',
    intro:
      'Tämä saavutettavuusseloste koskee seuraavaa digitaalista palvelua. Palveluun sovelletaan lakia digitaalisten palvelujen tarjoamisesta (306/2019), joka edellyttää, että digitaalisten palvelujen on oltava saavutettavia.',
    fields: {
      serviceIdentification: 'Palvelun tunnistetiedot',
      complianceStatus: 'Digipalvelun saavutettavuuden tila',
      nonCompliantContent: 'Ei-saavutettava sisältö',
      disproportionateBurden: 'Kohtuuton rasite',
      outOfScope: 'Lainsäädännön soveltamisalan ulkopuolella oleva sisältö',
      preparationMethod: 'Saavutettavuusselosteen laatiminen',
      feedback: 'Palaute ja yhteystiedot',
      enforcementProcedure: 'Täytäntöönpanomenettely',
    },
    labels: {
      serviceName: 'Palvelun nimi',
      serviceUrl: 'Verkko-osoite',
      serviceProvider: 'Palvelun tarjoaja',
      affectedCount: 'Havaintojen lukumäärä',
      issueDescription: 'Havainnon kuvaus',
      contactEmail: 'Sähköposti',
      contactName: 'Yhteyshenkilö',
      evaluationDate: 'Arviointipäivä',
      publicationDate: 'Selosteen julkaisupäivä',
      lastReviewed: 'Viimeksi tarkistettu',
    },
    placeholders: {
      serviceName: 'palvelun virallinen nimi',
      serviceUrl: 'https://...',
      serviceProvider: 'Palveluntarjoajan nimi (organisaatio)',
      disproportionateBurden:
        '_Mainitkaa tässä mahdolliset kohtuuttomaan rasitteeseen vetoavat osat ja perustelut. Jos sellaisia ei ole, kirjoittakaa:_ "Palveluntarjoaja ei ole vedonnut kohtuuttomaan rasitteeseen tämän palvelun saavutettavuuspuutteiden osalta."',
      outOfScope:
        '_Mainitkaa tässä lain soveltamisalan ulkopuolinen sisältö (esim. arkistoidut PDF-dokumentit ennen 23.9.2018, kolmansien osapuolten upotettu sisältö, suorat lähetykset). Jos sellaista ei ole, kirjoittakaa:_ "Palvelussa ei ole lain soveltamisalan ulkopuolelle jäävää sisältöä."',
      contactEmail: 'palaute@…',
    },
    complianceStatuses: {
      'fully-compliant': 'Digipalvelu täyttää saavutettavuusvaatimukset.',
      'partially-compliant':
        'Digipalvelu täyttää saavutettavuusvaatimukset osittain. Vaatimusten noudattamatta jättämiset ja vaatimuksiin sovellettavat poikkeukset on lueteltu jäljempänä.',
      'non-compliant': 'Digipalvelu ei täytä saavutettavuusvaatimuksia.',
    },
    complianceExplanations: {
      'fully-compliant': {
        default:
          'Automaattinen testaus ei löytänyt saavutettavuuspuutteita. Tämä ei kuitenkaan tarkoita, että palvelu olisi varmasti täysin saavutettava — manuaalinen arviointi on suositeltavaa, sillä automaattiset työkalut havaitsevat vain osan WCAG-vaatimusten rikkomuksista.',
        remediationStarted: 'Automaattinen testaus ei löytänyt saavutettavuuspuutteita.',
      },
      'partially-compliant': {
        default:
          'Saavutettavuusvaatimusten noudattamatta jättämiset on lueteltu seuraavassa kohdassa. Pyrimme korjaamaan havaitut puutteet kohtuullisessa ajassa.',
        remediationStarted:
          'Saavutettavuusvaatimusten noudattamatta jättämiset on lueteltu seuraavassa kohdassa. Korjaustoimenpiteet on aloitettu, ja pyrimme saattamaan ne loppuun kohtuullisessa ajassa.',
      },
      'non-compliant': {
        default:
          'Palvelussa on huomattava määrä saavutettavuuspuutteita, jotka on lueteltu seuraavassa kohdassa. Pyrimme korjaamaan puutteet kohtuullisessa ajassa.',
        remediationStarted:
          'Palvelussa on huomattava määrä saavutettavuuspuutteita, jotka on lueteltu seuraavassa kohdassa. Korjaustoimenpiteet on aloitettu.',
      },
    },
    nonCompliantIntro:
      'Seuraavat sisällöt eivät vielä täytä saavutettavuusvaatimuksia. Puutteet on luokiteltu WCAG 2.2 -onnistumiskriteerien mukaan.',
    noNonCompliantContent:
      'Automaattinen testaus ei löytänyt vaatimusten vastaisia osia. Manuaalinen arviointi on silti suositeltavaa.',
    levelLabel: 'taso',
    preparationMethods: {
      'self-assessment':
        'Tämän digipalvelun saavutettavuuden on arvioinut palveluntarjoaja itse.',
      'self-assessment-with-tooling':
        'Tämän digipalvelun saavutettavuuden on arvioinut palveluntarjoaja itsearviointina käyttäen automaattisia työkaluja (axe-core, QualWeb sekä Playwright-pohjaisia manuaalisia tarkistuksia).',
      'third-party-audit':
        'Tämän digipalvelun saavutettavuuden on arvioinut riippumaton kolmas osapuoli.',
    },
    feedbackText:
      'Otamme mielellämme vastaan palautetta tämän digipalvelun saavutettavuudesta. Voitte kertoa havaitsemistanne saavutettavuuspuutteista, pyytää saavutettavuuslainsäädännön soveltamisalan ulkopuolelle jäävän sisällön saavutettavassa muodossa tai antaa muuta palautetta.',
    responseTimeText:
      'Vastaamme palautteeseen 14 päivän kuluessa.',
    enforcementText:
      'Jos ette ole tyytyväinen saamaanne vastaukseen tai ette saa vastausta lainkaan kahden viikon aikana, voitte tehdä ilmoituksen valvontaviranomaiselle.',
    supervisoryAuthority: `**Valvontaviranomainen:**

Etelä-Suomen aluehallintovirasto
Saavutettavuuden valvonnan yksikkö
[https://www.saavutettavuusvaatimukset.fi](https://www.saavutettavuusvaatimukset.fi)
saavutettavuus@avi.fi
Puhelinvaihde: 0295 016 000`,
    footer:
      'Tämä saavutettavuusseloste on luotu automatisoidun arvioinnin pohjalta. Arvioinnissa havaittiin {count} A- ja AA-tason saavutettavuusvaatimusten vastaista kohtaa, jotka on lueteltu yllä. Tarkistakaa ja täydentäkää selostetta ennen julkaisua.',
  },
  en: {
    title: 'Accessibility statement',
    intro:
      'This accessibility statement applies to the digital service named below. The service is governed by EU Directive 2016/2102 on the accessibility of websites and mobile applications of public sector bodies, which requires public digital services to be accessible.',
    fields: {
      serviceIdentification: 'Service identification',
      complianceStatus: 'Compliance status',
      nonCompliantContent: 'Non-accessible content',
      disproportionateBurden: 'Disproportionate burden',
      outOfScope: 'Content not within the scope of the legislation',
      preparationMethod: 'Preparation of this accessibility statement',
      feedback: 'Feedback and contact information',
      enforcementProcedure: 'Enforcement procedure',
    },
    labels: {
      serviceName: 'Service name',
      serviceUrl: 'URL',
      serviceProvider: 'Service provider',
      affectedCount: 'Number of findings',
      issueDescription: 'Issue description',
      contactEmail: 'Email',
      contactName: 'Contact person',
      evaluationDate: 'Evaluation date',
      publicationDate: 'Statement first published',
      lastReviewed: 'Last reviewed',
    },
    placeholders: {
      serviceName: 'official service name',
      serviceUrl: 'https://...',
      serviceProvider: 'Service provider name (organisation)',
      disproportionateBurden:
        'List any parts where you invoke the disproportionate burden exemption, with justification. If none, write: "The service provider has not invoked disproportionate burden for any accessibility shortcomings of this service."',
      outOfScope:
        'List content outside the scope of the directive (e.g. archived PDFs from before 23 Sept 2018, third-party embedded content, live broadcasts). If none, write: "The service contains no content outside the scope of the legislation."',
      contactEmail: 'feedback@…',
    },
    complianceStatuses: {
      'fully-compliant': 'The digital service is fully compliant with the accessibility requirements.',
      'partially-compliant':
        'The digital service is partially compliant with the accessibility requirements. The non-compliances and applicable exemptions are listed below.',
      'non-compliant': 'The digital service is not compliant with the accessibility requirements.',
    },
    complianceExplanations: {
      'fully-compliant': {
        default:
          'Automated testing found no accessibility issues. This does not guarantee full accessibility — manual review is still recommended, as automated tools detect only a fraction of WCAG violations.',
        remediationStarted: 'Automated testing found no accessibility issues.',
      },
      'partially-compliant': {
        default:
          'The non-compliances are listed in the next section. We will address them within a reasonable timeframe.',
        remediationStarted:
          'The non-compliances are listed in the next section. Remediation is in progress and we aim to complete it within a reasonable timeframe.',
      },
      'non-compliant': {
        default:
          'The service has a substantial number of accessibility issues, listed below. We will address them within a reasonable timeframe.',
        remediationStarted:
          'The service has a substantial number of accessibility issues, listed below. Remediation has started.',
      },
    },
    nonCompliantIntro:
      'The following content does not yet meet the accessibility requirements. Issues are grouped by WCAG 2.2 success criterion.',
    noNonCompliantContent:
      'Automated testing did not detect any non-compliant content. Manual review is still recommended.',
    levelLabel: 'Level',
    preparationMethods: {
      'self-assessment': 'This statement is based on a self-assessment by the service provider.',
      'self-assessment-with-tooling':
        'This statement is based on a self-assessment by the service provider, using automated tooling (axe-core, QualWeb, and Playwright-based manual probes).',
      'third-party-audit': 'This statement is based on an audit by an independent third party.',
    },
    feedbackText:
      'We welcome feedback on the accessibility of this digital service. You can report accessibility issues, request out-of-scope content in an accessible format, or send other feedback.',
    responseTimeText:
      'We aim to respond to feedback within 14 days.',
    enforcementText:
      'If you are not satisfied with our response or do not receive any response within two weeks, you can file a report with the supervisory authority.',
    supervisoryAuthority: `**Supervisory authority (Finland):**

Regional State Administrative Agency for Southern Finland (AVI)
Accessibility Monitoring Unit
[https://www.saavutettavuusvaatimukset.fi](https://www.saavutettavuusvaatimukset.fi)
saavutettavuus@avi.fi
Switchboard: +358 295 016 000`,
    footer:
      'This accessibility statement was generated from an automated assessment. {count} Level A and AA non-compliances were detected (listed above). Please review and complete the statement before publishing.',
  },
}
