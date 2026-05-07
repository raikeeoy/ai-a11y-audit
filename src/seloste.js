// Generate an accessibility statement per EU Implementing Decision 2018/1523.
//
// Output is a Markdown document with one section per Traficom form field, in
// Finnish (or English). The user reviews and pastes each section into the
// corresponding form field at:
// https://eservices.traficom.fi/ContactForms/form/saavutettavuusseloste-tyokalu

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
  evaluationDate = new Date().toISOString().slice(0, 10),
  publicationDate = new Date().toISOString().slice(0, 10),
}) {
  const t = STRINGS[language] || STRINGS.fi
  const failedFindings = unified.findings.filter((f) => f.outcome === 'failed')
  const totalFlagged = unified.counts.failed + unified.counts.warning

  const complianceStatus =
    failedFindings.length === 0
      ? 'fully-compliant'
      : failedFindings.length > 30
        ? 'non-compliant'
        : 'partially-compliant'

  const lines = []
  lines.push(`# ${t.title}`)
  lines.push('')
  lines.push(t.intro)
  lines.push('')
  lines.push('---')
  lines.push('')

  lines.push(`## ${t.fields.serviceIdentification}`)
  lines.push('')
  lines.push(`**${t.labels.serviceName}:** ${serviceName || '[' + t.placeholders.serviceName + ']'}`)
  lines.push(`**${t.labels.serviceUrl}:** ${serviceUrl || '[' + t.placeholders.serviceUrl + ']'}`)
  lines.push(
    `**${t.labels.serviceProvider}:** ${serviceProvider || '[' + t.placeholders.serviceProvider + ']'}`,
  )
  lines.push('')

  lines.push(`## ${t.fields.complianceStatus}`)
  lines.push('')
  lines.push(`**${t.complianceStatuses[complianceStatus]}**`)
  lines.push('')
  lines.push(t.complianceExplanations[complianceStatus])
  lines.push('')

  lines.push(`## ${t.fields.nonCompliantContent}`)
  lines.push('')
  if (failedFindings.length === 0) {
    lines.push(t.noNonCompliantContent)
    lines.push('')
  } else {
    lines.push(t.nonCompliantIntro)
    lines.push('')
    const grouped = groupByCriterion(failedFindings)
    for (const [scId, list] of Object.entries(grouped)) {
      const meta = getCriterionMeta(scId)
      const heading = meta
        ? `### ${t.wcagPrefix} ${scId} ${meta.name} (${t.levelLabel} ${meta.level})`
        : `### ${scId}`
      lines.push(heading)
      lines.push('')
      lines.push(`**${t.labels.affectedCount}:** ${list.length}`)
      lines.push('')
      lines.push(`**${t.labels.issueDescription}:**`)
      lines.push('')
      // Use the first finding's description; engines describe the same SC similarly enough.
      lines.push(list[0].description || list[0].title || '')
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
  lines.push(`**${t.labels.evaluationDate}:** ${evaluationDate}`)
  lines.push(`**${t.labels.publicationDate}:** ${publicationDate}`)
  lines.push(`**${t.labels.lastReviewed}:** ${publicationDate}`)
  lines.push('')

  lines.push(`## ${t.fields.feedback}`)
  lines.push('')
  lines.push(t.feedbackText)
  lines.push('')
  lines.push(
    `**${t.labels.contactEmail}:** ${contactEmail || '[' + t.placeholders.contactEmail + ']'}`,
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
  lines.push(t.footer.replace('{count}', totalFlagged))
  return lines.join('\n')
}

function groupByCriterion(findings) {
  const groups = {}
  for (const f of findings) {
    const sc = f.primaryWcag || 'unmapped'
    if (!groups[sc]) groups[sc] = []
    groups[sc].push(f)
  }
  return groups
}

const STRINGS = {
  fi: {
    title: 'Saavutettavuusseloste',
    intro:
      'Tämä saavutettavuusseloste koskee alla nimettyä digitaalista palvelua. Tähän palveluun sovelletaan lakia digitaalisten palvelujen tarjoamisesta (306/2019), joka edellyttää, että julkisten verkkopalvelujen on oltava saavutettavia.',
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
        'Mainitse tässä mahdolliset kohtuuttomaan rasitteeseen vetoavat osat ja perustelut. Jos sellaisia ei ole, kirjoita: "Palveluntarjoaja ei ole vedonnut kohtuuttomaan rasitteeseen tämän palvelun saavutettavuuspuutteiden osalta."',
      outOfScope:
        'Mainitse tässä lain soveltamisalan ulkopuolinen sisältö (esim. arkistoidut PDF-dokumentit ennen 23.9.2018, kolmansien osapuolten upotettu sisältö, suorat lähetykset). Jos sellaista ei ole, kirjoita: "Palvelussa ei ole lain soveltamisalan ulkopuolelle jäävää sisältöä."',
      contactEmail: 'palaute@…',
    },
    complianceStatuses: {
      'fully-compliant': 'Digipalvelu täyttää saavutettavuusvaatimukset.',
      'partially-compliant':
        'Digipalvelu täyttää saavutettavuusvaatimukset osittain. Vaatimusten noudattamatta jättämiset ja vaatimuksiin sovellettavat poikkeukset on lueteltu jäljempänä.',
      'non-compliant': 'Digipalvelu ei täytä saavutettavuusvaatimuksia.',
    },
    complianceExplanations: {
      'fully-compliant':
        'Automaattinen testaus ei löytänyt saavutettavuuspuutteita. Tämä ei kuitenkaan tarkoita, että palvelu olisi varmasti täysin saavutettava — manuaalinen arviointi on suositeltavaa, sillä automaattiset työkalut havaitsevat vain osan WCAG-vaatimusten rikkomuksista.',
      'partially-compliant':
        'Saavutettavuusvaatimusten noudattamatta jättämiset ja niihin sovellettavat poikkeukset on lueteltu seuraavassa kohdassa. Pyrimme korjaamaan havaitut puutteet kohtuullisessa ajassa.',
      'non-compliant':
        'Palvelussa on huomattava määrä saavutettavuuspuutteita, jotka on lueteltu seuraavassa kohdassa. Korjaustoimenpiteet on aloitettu.',
    },
    nonCompliantIntro:
      'Seuraavat sisällöt eivät vielä täytä saavutettavuusvaatimuksia. Puutteet on luokiteltu WCAG 2.2 -onnistumiskriteerien mukaan.',
    noNonCompliantContent:
      'Automaattinen testaus ei löytänyt vaatimusten vastaisia osia. Manuaalinen arviointi on silti suositeltavaa.',
    wcagPrefix: 'WCAG',
    levelLabel: 'taso',
    preparationMethods: {
      'self-assessment':
        'Tämän digipalvelun saavutettavuuden on arvioinut palveluntarjoaja itse.',
      'self-assessment-with-tooling':
        'Tämän digipalvelun saavutettavuuden on arvioinut palveluntarjoaja itsearviointina käyttäen automaattisia työkaluja (QualWeb, axe-core ja Playwright-pohjaisia manuaalisia tarkistuksia).',
      'third-party-audit':
        'Tämän digipalvelun saavutettavuuden on arvioinut riippumaton kolmas osapuoli.',
    },
    feedbackText:
      'Otamme mielellämme vastaan palautetta tämän digipalvelun saavutettavuudesta. Voitte kertoa havaitsemistanne saavutettavuuspuutteista, pyytää saavutettavuuslainsäädännön soveltamisalan ulkopuolelle jäävän sisällön saavutettavassa muodossa tai antaa muuta palautetta.',
    responseTimeText:
      'Vastaamme palautteeseen 14 päivän kuluessa. Jos ette ole tyytyväinen vastaukseen tai ette saa vastausta lainkaan kahden viikon aikana, voitte tehdä ilmoituksen valvontaviranomaiselle.',
    enforcementText:
      'Jos ette ole tyytyväinen saamaanne vastaukseen tai ette saa vastausta lainkaan kahden viikon aikana, voitte tehdä ilmoituksen valvontaviranomaiselle.',
    supervisoryAuthority:
      `**Valvontaviranomainen:**\n\nEtelä-Suomen aluehallintovirasto\nSaavutettavuuden valvonnan yksikkö\n[https://www.saavutettavuusvaatimukset.fi](https://www.saavutettavuusvaatimukset.fi)\nsaavutettavuus@avi.fi\nPuhelinvaihde: 0295 016 000`,
    footer:
      'Tämä saavutettavuusseloste on luotu automatisoidun arvioinnin pohjalta. Arvioinnissa havaittiin {count} merkintää (failed + warning) ennen manuaalista tarkistusta. Tarkistakaa ja täydentäkää selostetta ennen julkaisua.',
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
      'fully-compliant':
        'Automated testing found no accessibility issues. This does not guarantee full accessibility — manual review is still recommended, as automated tools detect only a fraction of WCAG violations.',
      'partially-compliant':
        'The non-compliances and applicable exemptions are listed in the next section. We are working to fix them within a reasonable timeframe.',
      'non-compliant':
        'The service has a substantial number of accessibility issues, listed in the next section. Remediation work has started.',
    },
    nonCompliantIntro:
      'The following content does not yet meet the accessibility requirements. Issues are grouped by WCAG 2.2 success criterion.',
    noNonCompliantContent:
      'Automated testing did not detect any non-compliant content. Manual review is still recommended.',
    wcagPrefix: 'WCAG',
    levelLabel: 'Level',
    preparationMethods: {
      'self-assessment': 'This statement is based on a self-assessment by the service provider.',
      'self-assessment-with-tooling':
        'This statement is based on a self-assessment by the service provider, using automated tooling (QualWeb, axe-core, and Playwright-based manual probes).',
      'third-party-audit': 'This statement is based on an audit by an independent third party.',
    },
    feedbackText:
      'We welcome feedback on the accessibility of this digital service. You can report accessibility issues, request out-of-scope content in an accessible format, or send other feedback.',
    responseTimeText:
      'We aim to respond to feedback within 14 days. If you are not satisfied with our response or do not receive any response within two weeks, you can file a report with the supervisory authority.',
    enforcementText:
      'If you are not satisfied with our response or do not receive any response within two weeks, you can file a report with the supervisory authority.',
    supervisoryAuthority:
      `**Supervisory authority (Finland):**\n\nRegional State Administrative Agency for Southern Finland (AVI)\nAccessibility Monitoring Unit\n[https://www.webaccessibility.fi](https://www.webaccessibility.fi)\nsaavutettavuus@avi.fi\nSwitchboard: +358 295 016 000`,
    footer:
      'This accessibility statement was generated from an automated assessment. {count} findings (failed + warning) were detected before manual review. Please review and complete the statement before publishing.',
  },
}
