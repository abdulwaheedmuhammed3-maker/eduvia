/* Eduvia on-device objective quiz builder. Source-backed conceptual questions only. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.eduStudyQuizCore = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  const STOP_WORDS = new Set((
    'about above after again against all also although among another any are around because been before being ' +
    'below between both but can cannot could did does doing during each either else for from further had has have ' +
    'having here how into its itself just more most much must neither nor not now off once only other our out over ' +
    'own same should since some such than that the their them then there these they this those through too under ' +
    'until upon very was were what when where which while who why will with would you your ' +
    'according based called describes described example examples including includes made make makes many method ' +
    'methods process processes system systems using uses used work works'
  ).split(/\s+/));

  const COURSE_CODE_RE = /\b[A-Z]{2,5}\s*[-/]?\s*\d{2,4}\b/i;
  const ADMIN_PATTERNS = [
    /\busers?\s+accepts?\s+to\s+be\s+bound\b/i,
    /\bby\s+using\s+(?:the\s+)?content\b/i,
    /\bterms?\s+of\s+(?:use|service)\b/i,
    /\bopen\s+access\s+repository\b/i,
    /\bcontent\s+authoring\s+course\b/i,
    /\bcourse\s+authoring\b/i,
    /\b(?:prepared|compiled|submitted|authored|edited)\s+by\b/i,
    /\ball\s+rights\s+reserved\b|\bcopyright\b|\bISBN\b|\bISSN\b/i,
    /\b(?:matriculation|registration)\s+(?:number|no\.?)\b/i
  ];
  const FACT_PREDICATE_RE = /\b(?:is|are|was|were|means|refers?\s+to|defined\s+as|describes?|defines?|stores?|connects?|follows?|uses?|contains?|consists?\s+of|comprises?|represents?|provides?|supports?|allows?|enables?|holds?|organizes?|organises?|divides?|halves|splits?|searches?|sorts?|retrieves?|requires?|has|have|can)\b/i;
  const QUESTION_LEAD_RE = /^(?:what|why|how|which|define|explain|discuss|describe|list|state|write|fill|complete|answer)\b/i;

  const normalize = value => String(value || '').toLocaleLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim();

  function asList(value) {
    if (Array.isArray(value)) return value;
    return String(value || '').split(/[\r\n;,|]+/);
  }

  function cleanConcept(value) {
    const concept = String(value || '').replace(/^\s*[\d.)-]+\s*/, '')
      .replace(/^[\s"'“”‘’]+|[\s"'“”‘’.,;:!?]+$/g, '')
      .replace(/\s+/g, ' ').trim();
    const key = normalize(concept);
    if (!key || concept.length < 3 || concept.length > 64) return '';
    if (COURSE_CODE_RE.test(concept) || ADMIN_PATTERNS.some(pattern => pattern.test(concept)) || FACT_PREDICATE_RE.test(concept) || QUESTION_LEAD_RE.test(concept)) return '';
    const words = key.split(' ');
    if (words.length > 5 || words.every(word => STOP_WORDS.has(word))) return '';
    if (words.length === 1 && STOP_WORDS.has(words[0])) return '';
    return concept;
  }

  function addUnique(target, value, blockedConcepts) {
    const concept = cleanConcept(value);
    const key = normalize(concept);
    if (!concept || blockedConcepts?.has(key) || target.some(item => normalize(item) === key)) return;
    target.push(concept);
  }

  function splitSentences(value) {
    return String(value || '')
      .replace(/\r/g, '\n')
      .replace(/\[(?:SOURCE|PAGE|SLIDE|SECTION):?[^\]]*\]/gi, ' ')
      .replace(/^\s*(?:[-*•]|\d+[.)]|[A-D][.)])\s*/gm, '')
      .split(/(?<=[.!?])\s+|\n+/)
      .map(sentence => sentence.replace(/\s+/g, ' ').trim())
      .filter(sentence => sentence.length >= 32 && sentence.length <= 300);
  }

  function looksLikeHeading(sentence) {
    const text = String(sentence || '').trim();
    const letters = text.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 8 && letters === letters.toLocaleUpperCase() && !/[.!?]$/.test(text)) return true;
    if (/^(?:course|course code|course title|subject|author|department|faculty|school|university|semester|academic session|team)\s*[:\-]/i.test(text)) return true;
    return false;
  }

  function isAdministrativeSentence(sentence) {
    const text = String(sentence || '').trim();
    return COURSE_CODE_RE.test(text) ||
      ADMIN_PATTERNS.some(pattern => pattern.test(text)) ||
      looksLikeHeading(text);
  }

  function isAcademicFactSentence(sentence) {
    const text = String(sentence || '').trim();
    if (text.length < 38 || text.length > 300 || isAdministrativeSentence(text) || QUESTION_LEAD_RE.test(text)) return false;
    const words = text.match(/[A-Za-z0-9+#-]+/g) || [];
    if (words.length < 6 || !FACT_PREDICATE_RE.test(text)) return false;
    return true;
  }

  function sourcePassages(sources) {
    const output = [];
    const seen = new Set();
    (Array.isArray(sources) ? sources : []).forEach(source => {
      if (!source || typeof source !== 'object') return;
      const fullText = String(source.text || '');
      const chunks = Array.isArray(source.index?.chunks) ? source.index.chunks : [];
      const units = chunks.length
        ? chunks.map(chunk => ({
            text: fullText.slice(Number(chunk.start) || 0, Number(chunk.end) || 0),
            location: chunk.page ? 'Page ' + chunk.page
              : chunk.slide ? 'Slide ' + chunk.slide
              : String(chunk.section || source.location || ''),
            section: String(chunk.section || '')
          }))
        : [{ text: fullText, location: String(source.location || ''), section: String(source.section || '') }];

      units.forEach(unit => {
        splitSentences(unit.text).forEach(sentence => {
          if (!isAcademicFactSentence(sentence)) return;
          const identity = normalize(sentence);
          if (seen.has(identity)) return;
          seen.add(identity);
          output.push({
            sentence,
            source: String(source.name || source.source || 'Course material'),
            location: String(unit.location || source.location || ''),
            section: String(unit.section || source.section || ''),
            citation: String(source.citation || [
              source.name || source.source || 'Course material',
              unit.location || source.location || ''
            ].filter(Boolean).join(' · ')),
            materialId: String(source.id || source.materialId || '')
          });
        });
      });
    });
    return output;
  }

  const QUESTION_SECTION_RE = /^(?:self[-\s]?assessment(?:\s+questions?)?|tutor[-\s]?marked assessment(?:\s+questions?)?|tutor[-\s]?marked assignment(?:\s+questions?)?|tma(?:\s+questions?)?|review(?: and discussion)? questions?|revision questions?|study questions?|tutorial questions?|practice questions?|past questions?|previous examination questions?|exam(?:ination)? questions?|multiple[- ]choice questions?|quiz questions?|question bank|questions? for (?:review|discussion)|discussion questions?|chapter review questions?|end[-\s]?of[-\s]?unit questions?|review exercises?|revision exercises?|class exercises?|practical exercises?|programming exercises?|exercise(?:s)?|assignment(?:s)?|homework|try it yourself|test your understanding|check your understanding|assessment questions?)(?:\b|[\s:().\d-])/i;
  const QUESTION_START_RE = /^(?:what|why|how|which|when|where|who|whom|whose|is|are|was|were|am|do|does|did|can|could|would|should|will|shall|may|might|has|have|had)\b/i;
  const TASK_START_RE = /^(?:define|explain|describe|discuss|list|state|mention|identify|differentiate|distinguish|compare|contrast|enumerate|expound|elucidate|highlight|illustrate|outline|give|write|draw|construct|design|calculate|solve|show|demonstrate|trace|develop|implement|evaluate|analyse|analyze|examine|justify|specify|name|suggest|indicate|find|prove|tabulate|complete|perform|prepare|classify|summarise|summarize|derive|compute|select|choose|arrange|convert|briefly|using|suppose|assume|assuming|consider|create|formulate|propose|investigate|measure|record|plot|sketch|match|visit|work|sate|answer|carry out|execute|apply|given|use|test|verify|check|remove|insert|add|delete|search|sort|read|write out|fill|tick|circle|underline|mark|determine|obtain|calculate the|work out|find out)\b/i;
  const PROMPT_LEAD_SOURCE = '(?:what|why|how|which|when|where|who|whom|whose|is|are|was|were|am|do|does|did|can|could|would|should|will|shall|may|might|has|have|had|define|explain|describe|discuss|list|state|mention|identify|differentiate|distinguish|compare|contrast|enumerate|expound|elucidate|highlight|illustrate|outline|give|write|draw|construct|design|calculate|solve|show|demonstrate|trace|develop|implement|evaluate|analyse|analyze|examine|justify|specify|name|suggest|indicate|find|prove|tabulate|complete|perform|prepare|classify|summarise|summarize|derive|compute|select|choose|arrange|convert|briefly|using|suppose|assume|assuming|consider|create|formulate|propose|investigate|measure|record|plot|sketch|match|visit|work|sate|answer|carry out|execute|apply|given|use|test|verify|check|remove|insert|add|delete|search|sort|read|write out|fill|tick|circle|underline|mark|determine|obtain|work out|find out)';

  function isDocumentFrontMatter(value) {
    const text = String(value || '').trim();
    if (!text) return true;
    if (ADMIN_PATTERNS.some(pattern => pattern.test(text))) return true;
    if (/^(?:DATA STRUCTURE AND ALGORITHM|COURSE MATERIAL|LECTURE NOTES?|STUDY MATERIAL)(?:\s|$)/i.test(text)) return true;
    if (/\b(?:published by|first printed|reprint\s*:|email\s*:|website\s*:|available in open access|creative commons|attribution-sharealike|centre for open and distance learning|university of ilorin|development team|authoring team|team oluwasago)\b/i.test(text)) return true;
    return false;
  }

  function stripQuestionPrefix(value) {
    const text = String(value || '').trim();
    const prefix = text.match(/^(?:(?:[•▪●*-]\s+)|(?:\[(?:question|q|saq|task|activity|exercise|assignment)\s*[\w.-]*\]\s*)|(?:(?:question|q|saq|task|activity|exercise|assignment)\s*(?:no\.?\s*)?[\w.-]*\s*[:.)–—-]\s*)|(?:(?:\d{1,2}(?:\.\d+)*|[a-z]|[ivx]{1,4})[.)]\s*))/i);
    return {
      text: prefix ? text.slice(prefix[0].length).trim() : text,
      numbered: !!prefix,
      bullet: !!prefix && /^[•▪●*-]/.test(prefix[0].trim()),
      label: prefix ? prefix[0].trim() : ''
    };
  }

  function isQuestionSectionHeading(value) {
    const text=String(value || '').replace(/^\s*(?:unit\s+\d+\s*[:.-]?\s*)?/i, '').trim();
    const prefixed=stripQuestionPrefix(text);
    if(prefixed.numbered&&(QUESTION_START_RE.test(prefixed.text)||TASK_START_RE.test(prefixed.text)))return false;
    return QUESTION_SECTION_RE.test(text);
  }

  function activityHeading(value) {
    const match=String(value||'').trim().match(/^activity\s*(\d+)\s*[:.)–—-]\s*(.*)$/i);
    return match ? {number:match[1], title:String(match[2]||'').trim()} : null;
  }

  function isLikelyOtherHeading(value) {
    const text = String(value || '').trim();
    if (!text || text.length > 100 || /[.!?]$/.test(text)) return false;
    if (/^(?:unit|module|chapter|topic|lecture)\s+\d+/i.test(text)) return true;
    if (/^(?:summary|further reading|references?|reference books|bibliography|introduction|conclusion|learning outcomes|main content|assessment and grading|requirements for success)$/i.test(text)) return true;
    const letters = text.replace(/[^A-Za-z]/g, '');
    return letters.length >= 8 && letters === letters.toLocaleUpperCase();
  }

  function promptFragments(value) {
    let text = String(value || '').replace(/\r/g, '\n');
    text = text.replace(/(\[(?:PAGE|SLIDE|SECTION|SOURCE)\s*:?[^\]]+\])/gi, '\n$1\n');
    text = text
      .replace(/\s+(?=Activity\s+\d+\s*[:.)–—-])/gi, '\n')
      .replace(/\s+(?=[•▪●]\s*)/g, '\n')
      .replace(/\s+(?=(?:Self[-\s]?Assessment(?:\s+Questions?)?|Tutor[-\s]?Marked Assessment(?:\s+Questions?)?|Tutor[-\s]?Marked Assignment(?:\s+Questions?)?|TMA(?:\s+Questions?)?|Review Questions?|Revision Questions?|Activity\s+\d+)\b)/gi, '\n')
      .replace(new RegExp('([!?]|(?<!\\d)\\.)\\s+(?=(?:\\d{1,2}(?:\\.\\d+)*[.)]\\s*)?' + PROMPT_LEAD_SOURCE + '\\b)', 'gi'), '$1\n')
      .replace(new RegExp('\\s+(?=\\d{1,2}(?:\\.\\d+)*[.)]\\s*(?:' + PROMPT_LEAD_SOURCE + ')\\b)', 'gi'), '\n')
      .replace(new RegExp('\\s+(?=(?:question|q|saq|task|activity|exercise|assignment)\\s*(?:no\\.?\\s*)?[\\w.-]*\\s*[:.)–—-])', 'gi'), '\n')
      .replace(/\s+(?=\[(?:question|q|saq|task|activity|exercise|assignment)\s*[\w.-]*\])/gi, '\n')
      .replace(new RegExp('((?:self[-\\s]?assessment(?:\\s+questions?)?|tutor[-\\s]?marked assessment(?:\\s+questions?)?|tutor[-\\s]?marked assignment(?:\\s+questions?)?|tma(?:\\s+questions?)?))\\s*(?=' + PROMPT_LEAD_SOURCE + '\\b)', 'gi'), '$1\n');
    return text.split(/\n+/).map(line => line.trim()).filter(Boolean);
  }

  function documentQuestionId(item) {
    return normalize([
      item?.source || item?.name || '',
      item?.location || '',
      item?.prompt || item?.question || ''
    ].join(' | '));
  }

  function selectDocumentQuestions(questions, count, previousIds = [], random = Math.random) {
    const list = Array.isArray(questions) ? questions.slice() : [];
    const wanted = Math.max(1, Math.min(50, Math.floor(Number(count) || 10)));
    if (list.length <= wanted) return list;

    const recent = new Set((Array.isArray(previousIds) ? previousIds : []).map(String));
    const fresh = list.filter(item => !recent.has(documentQuestionId(item)));
    const pool = (fresh.length >= wanted ? fresh : list).slice();

    for (let i = pool.length - 1; i > 0; i--) {
      const sample = Number(random());
      const j = Math.max(0, Math.min(i, Math.floor((Number.isFinite(sample) ? sample : 0) * (i + 1))));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, wanted);
  }

  function extractDocumentQuestions(sources, limit = 2000) {
    const output = [];
    const seen = new Map();
    const max = Math.max(1, Math.min(2000, Math.floor(Number(limit) || 2000)));

    (Array.isArray(sources) ? sources : []).forEach(source => {
      if (!source || typeof source !== 'object') return;
      const fullText = String(source.text || '');
      if (!fullText.trim()) return;

      let page = '', slide = '', section = '';
      let inQuestionSection = false;
      let inActivity = false;
      let activityTitle = '';
      let pending = null;

      const addQuestion = (sourceItem, questionText) => {
        const question = String(questionText||'').replace(/\s+/g, ' ').trim()
          .replace(/^[\s"'“”‘’]+|[\s"'“”‘’]+$/g, '')
          .replace(/[ \t]+([,;:.!?])/g, '$1');
        if (question.length < 8 || question.length > 1600 || isDocumentFrontMatter(question)) return;

        const clean = stripQuestionPrefix(question).text;
        if (!clean || isDocumentFrontMatter(clean)) return;
        const words = clean.match(/[A-Za-z0-9+#-]+/g) || [];
        if (words.length < 2) return;

        const isQuestion = QUESTION_START_RE.test(clean) &&
          (/\?/.test(question) || sourceItem.numbered || sourceItem.inQuestionSection);
        const isTask = TASK_START_RE.test(clean) &&
          (sourceItem.numbered || sourceItem.inQuestionSection || sourceItem.inActivity || sourceItem.bullet || /\?$/.test(question));
        const isActivityTask = !!sourceItem.inActivity && question.length >= 12;
        if (!isQuestion && !isTask && !isActivityTask) return;

        const identity = normalize(clean);
        if (!identity) return;
        const locationParts = [];
        if (sourceItem.page) locationParts.push('Page ' + sourceItem.page);
        if (sourceItem.slide) locationParts.push('Slide ' + sourceItem.slide);
        if (sourceItem.section) locationParts.push(sourceItem.section);
        const location = locationParts.join(' · ') || String(source.location || 'Course material');
        const name = String(source.name || source.source || 'Course material');
        const citation = [name, location].filter(Boolean).join(' · ');

        if (seen.has(identity)) {
          const existing=seen.get(identity);
          if(!existing.occurrences.some(item=>item.location===location)){
            existing.occurrences.push({page:sourceItem.page||null,slide:sourceItem.slide||null,section:sourceItem.section||'',location,citation});
            existing.locations.push(location);
            existing.citations.push(citation);
            existing.location=existing.locations.join(' ; ');
            existing.citation=existing.citations.join(' ; ');
          }
          return;
        }

        const item={
          question:clean,
          prompt:clean,
          questionKind:isQuestion?'question':'task',
          answer:'',
          source:name,
          location,
          citation,
          locations:[location],
          citations:[citation],
          occurrences:[{page:sourceItem.page||null,slide:sourceItem.slide||null,section:sourceItem.section||'',location,citation}],
          materialId:String(source.id||source.materialId||''),
          section:sourceItem.section||'',
          page:sourceItem.page||null,
          slide:sourceItem.slide||null,
          fromDocument:true
        };
        seen.set(identity,item);
        output.push(item);
      };

      const flush = () => {
        if (!pending) return;
        const sourceItem=pending;
        const question=sourceItem.text;
        pending=null;
        addQuestion(sourceItem,question);
      };

      const lines=promptFragments(fullText);
      for(const rawLine of lines){
        const marker=rawLine.match(/^\[(PAGE|SLIDE|SECTION|SOURCE)\s*:?\s*([^\]]+)\]$/i);
        if(marker){
          flush();
          const kind=marker[1].toLowerCase(),value=marker[2].trim();
          if(kind==='page'){
            page=value;
            if(inActivity){inActivity=false;activityTitle='';}
          }
          if(kind==='slide')slide=value;
          if(kind==='section'){
            section=value;
            inQuestionSection=isQuestionSectionHeading(value);
            inActivity=false;
            activityTitle='';
          }
          continue;
        }

        const activity=activityHeading(rawLine);
        if(activity){
          flush();
          inActivity=true;
          inQuestionSection=true;
          activityTitle='Activity '+activity.number+(activity.title?': '+activity.title:'');
          section=activityTitle;
          if(activity.title){
            pending={
              text:activityTitle,
              numbered:true,
              inQuestionSection:true,
              inActivity:true,
              bullet:false,
              page,slide,section
            };
          }
          continue;
        }

        if(isQuestionSectionHeading(rawLine)){
          flush();
          inQuestionSection=true;
          inActivity=false;
          activityTitle='';
          if(!section||isQuestionSectionHeading(section))section=rawLine;
          continue;
        }

        if(isLikelyOtherHeading(rawLine)){
          flush();
          inQuestionSection=false;
          inActivity=false;
          activityTitle='';
          section=rawLine;
          continue;
        }

        if(isDocumentFrontMatter(rawLine)){
          flush();
          continue;
        }

        const stripped=stripQuestionPrefix(rawLine);
        const candidate=stripped.text;
        const questionLead=QUESTION_START_RE.test(candidate);
        const taskLead=TASK_START_RE.test(candidate);
        const explicitQuestion=questionLead&&(/\?/.test(candidate)||stripped.numbered||inQuestionSection);
        const explicitTask=taskLead&&(stripped.numbered||inQuestionSection||inActivity||stripped.bullet||/\?$/.test(candidate));

        if(inActivity){
          if(pending&&pending.text.length<1500){
            pending.text+=' '+candidate;
          }else if(candidate){
            pending={
              text:activityTitle?activityTitle+' — '+candidate:candidate,
              numbered:true,
              bullet:stripped.bullet,
              inQuestionSection:true,
              inActivity:true,
              page,slide,section
            };
          }
          continue;
        }

        if(explicitQuestion||explicitTask){
          flush();
          pending={
            text:candidate,
            numbered:stripped.numbered,
            bullet:stripped.bullet,
            inQuestionSection,
            inActivity,
            page,slide,section
          };
          const requiresContinuation=/(?:following|below|listed|mentioned|each of the following|with the aid of a diagram)(?:\s+\w+){0,4}\s*[:?]?$/i.test(candidate);
          if((/[.!?]$/.test(candidate)&&!requiresContinuation)||candidate.length>=1500)flush();
          continue;
        }

        if(pending&&pending.text.length<1500){
          const isSubpart=/^(?:[a-z]|[ivx]{1,4})[.)]\s*/i.test(rawLine);
          const likelyContinuation=/^[A-Za-z(]/.test(rawLine);
          const startsNewContext=isLikelyOtherHeading(rawLine)||isQuestionSectionHeading(rawLine)||activityHeading(rawLine);
          if(!startsNewContext&&(isSubpart||likelyContinuation)){
            pending.text+=' '+rawLine;
            const requiresContinuation=/(?:following|below|listed|mentioned|each of the following|with the aid of a diagram)(?:\s+\w+){0,4}\s*[:?]?$/i.test(pending.text);
            if(/[.!?]$/.test(rawLine)&&!requiresContinuation)flush();
            continue;
          }
        }
        flush();
      }
      flush();
    });

    return output.slice(0,max);
  }

  function assessmentPattern(question) {
    const raw=String(question?.prompt||question?.question||'').trim();
    const text=stripQuestionPrefix(raw).text;
    const first=(text.match(/^[A-Za-z]+/)||[''])[0].toLowerCase();
    const verb=(text.match(TASK_START_RE)||[])[0]?.toLowerCase()||'';
    const patterns=[];
    if(/^(?:what|why|how|which|when|where|who|whose)\b/i.test(text))patterns.push(first+'-question');
    if(/^(?:is|are|was|were|do|does|did|can|could|would|should|will|has|have|had)\b/i.test(text))patterns.push('closed-or-explanatory-question');
    if(verb)patterns.push('command-'+verb);
    if(/\b(?:algorithm|pseudocode|flowchart|program|code|implement|write a program)\b/i.test(text))patterns.push('algorithm-or-programming-task');
    if(/\b(?:calculate|compute|determine|find|derive|solve|prove)\b/i.test(text))patterns.push('worked-problem');
    if(/\b(?:compare|contrast|differentiate|distinguish)\b/i.test(text))patterns.push('comparison');
    if(/\b(?:given|suppose|assume|consider|scenario|case study)\b/i.test(text))patterns.push('scenario-or-application');
    if(/\b(?:i{1,3}|iv|[a-z])\s*[).]/i.test(text)||/\b(?:first|second|third|following parts)\b/i.test(text))patterns.push('multipart');
    if(/\b(?:draw|sketch|plot|construct|trace|design)\b/i.test(text))patterns.push('diagram-or-construction');
    if(!patterns.length)patterns.push(question?.questionKind==='task'?'practical-task':'direct-question');
    return [...new Set(patterns)];
  }

  function buildAssessmentStyleProfile(documentQuestions, options = {}) {
    const questions=(Array.isArray(documentQuestions)?documentQuestions:[])
      .filter(item=>item&&typeof (item.prompt||item.question)==='string')
      .slice(0,2000);
    const verbCounts=new Map(),patternCounts=new Map(),kindCounts=new Map();
    let wordTotal=0,multipartCount=0,commandCount=0;
    const examples=[],patternExampleCounts=new Map();
    questions.forEach((item,index)=>{
      const prompt=String(item.prompt||item.question||'').trim();
      const clean=stripQuestionPrefix(prompt).text;
      const words=clean.match(/[A-Za-z0-9+#-]+/g)||[];
      wordTotal+=words.length;
      const pattern=assessmentPattern(item);
      pattern.forEach(name=>patternCounts.set(name,(patternCounts.get(name)||0)+1));
      if(pattern.includes('multipart'))multipartCount++;
      const command=(clean.match(TASK_START_RE)||[])[0]?.toLowerCase();
      if(command){commandCounts++;verbCounts.set(command,(verbCounts.get(command)||0)+1);}
      const kind=item.questionKind||'question';
      kindCounts.set(kind,(kindCounts.get(kind)||0)+1);
      const primary=pattern[0]||'direct-question';
      const representativeCount=patternExampleCounts.get(primary)||0;
      if(examples.length<24&&representativeCount<4){
        patternExampleCounts.set(primary,representativeCount+1);
        examples.push({
          id:'style-'+(index+1),
          prompt:prompt.slice(0,700),
          questionKind:kind,
          patterns:pattern,
          citation:String(item.citation||item.location||item.source||'').slice(0,180)
        });
      }
    });
    const rank=map=>[...map.entries()].sort((a,b)=>b[1]-a[1]).map(([name,count])=>({name,count}));
    return {
      assessmentCount:questions.length,
      averageWords:questions.length?Math.round(wordTotal/questions.length):0,
      multipartRate:questions.length?Number((multipartCount/questions.length).toFixed(2)):0,
      commandPromptRate:questions.length?Number((commandCount/questions.length).toFixed(2)):0,
      commandVerbs:rank(verbCounts).slice(0,18),
      promptPatterns:rank(patternCounts).slice(0,24),
      questionKinds:rank(kindCounts),
      examples,
      localeNeutral:true
    };
  }

  function selectDistributedSourceFacts(items, limit = 32) {
    const list=Array.isArray(items)?items.filter(Boolean):[];
    const wanted=Math.max(1,Math.min(64,Math.floor(Number(limit)||32)));
    if(list.length<=wanted)return list.slice();
    const selected=[];
    const selectedIds=new Set();
    const bucketCount=Math.min(wanted,list.length);
    const buckets=Array.from({length:bucketCount},()=>[]);
    list.forEach((item,index)=>{
      const bucket=Math.min(bucketCount-1,Math.floor(index/list.length*bucketCount));
      buckets[bucket].push({item,index});
    });
    for(const bucket of buckets){
      const candidate=bucket.find(entry=>{
        const key=normalize(entry.item.sentence||entry.item.text||entry.item.id||entry.index);
        return key&&!selectedIds.has(key);
      });
      if(!candidate)continue;
      const key=normalize(candidate.item.sentence||candidate.item.text||candidate.item.id||candidate.index);
      selected.push(candidate.item);
      selectedIds.add(key);
    }
    if(selected.length<wanted){
      for(const item of list){
        const key=normalize(item.sentence||item.text||item.id||'');
        if(!key||selectedIds.has(key))continue;
        selected.push(item);selectedIds.add(key);
        if(selected.length>=wanted)break;
      }
    }
    return selected;
  }

  function containsPhrase(sentence, phrase) {
    const text = ' ' + normalize(sentence) + ' ';
    const term = ' ' + normalize(phrase) + ' ';
    return term.length > 2 && text.includes(term);
  }

  function inferLeadingConcept(sentence) {
    const predicate = /\s+(?:is|are|was|were|means|refers?\s+to|defined\s+as|describes?|defines?|stores?|connects?|follows?|uses?|contains?|consists?\s+of|comprises?|represents?|provides?|supports?|allows?|enables?|holds?|organizes?|organises?|divides?|halves|splits?|searches?|sorts?|retrieves?|requires?|has|have|can)\b/i;
    const match = String(sentence || '').match(/^(.+?)\s+(?:is|are|was|were|means|refers?\s+to|defined\s+as|describes?|defines?|stores?|connects?|follows?|uses?|contains?|consists?\s+of|comprises?|represents?|provides?|supports?|allows?|enables?|holds?|organizes?|organises?|divides?|halves|splits?|searches?|sorts?|retrieves?|requires?|has|have|can)\b/i);
    if (!match || !predicate.test(sentence)) return '';
    const subject = match[1]
      .replace(/^(?:a|an|the)\s+/i, '')
      .replace(/\s+(?:repeatedly|usually|generally|typically|often|always|sometimes|commonly)$/i, '')
      .trim();
    if (!subject || subject.split(/\s+/).length > 4 || /[,;:]/.test(subject)) return '';
    return cleanConcept(subject);
  }

  function chooseAnswer(sentence, explicitConcepts) {
    const matches = explicitConcepts.filter(term => containsPhrase(sentence, term));
    if (matches.length) return matches.sort((a, b) => normalize(b).length - normalize(a).length)[0];
    return inferLeadingConcept(sentence);
  }

  function makeDescription(sentence, concept) {
    const source = String(sentence || '');
    const term = String(concept || '');
    const index = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
    if (index < 0) return '';
    let description = source.slice(0, index) + source.slice(index + term.length);
    description = description
      .replace(/^\s*[,;:—–-]+\s*/, '')
      .replace(/^\s*(?:is|are|was|were|means|refers?\s+to|defined\s+as)\b\s*/i, '')
      .replace(/^\s*[,;:—–-]+\s*/, '')
      .replace(/[.!?]+\s*$/, '')
      .trim();
    if (description.length < 18 || description.length > 240) return '';
    return description.charAt(0).toLocaleLowerCase() + description.slice(1);
  }

  function stableHash(value) {
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
      hash ^= value.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function shuffled(options, seed) {
    const result = options.slice();
    for (let index = result.length - 1; index > 0; index -= 1) {
      const target = stableHash(seed + ':' + index) % (index + 1);
      [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
  }

  function isObjectiveQuestion(question) {
    if (!question || question.qualityVersion !== 2) return false;
    const prompt = String(question.prompt || question.question || '').trim();
    const options = Array.isArray(question.options) ? question.options : [];
    if (!/^Which concept is best described by this statement\? “.+”$/i.test(prompt)) return false;
    if (/_{3,}|\bpublication\b|\bterms? of use\b|\bopen access repository\b/i.test(prompt)) return false;
    if (options.length !== 4 || new Set(options.map(normalize)).size !== 4) return false;
    if (!options.every(option => cleanConcept(option) && normalize(option) === normalize(cleanConcept(option)))) return false;
    if (!Number.isInteger(question.correctOption) || question.correctOption < 0 || question.correctOption > 3) return false;
    return normalize(options[question.correctOption]) === normalize(question.answer);
  }

  function buildObjectiveQuestions(record, sources, courseTopics, count) {
    const context = record && typeof record === 'object' ? record : {};
    const reflection = context.reflection || {};
    const blockedConcepts = new Set(
      [context.courseName, context.courseTitle, context.courseCode, context.code]
        .map(normalize).filter(Boolean)
    );
    const passages = sourcePassages(sources);
    const explicitConcepts = [];
    const addConcept = value => addUnique(explicitConcepts, value, blockedConcepts);

    asList(courseTopics).forEach(addConcept);
    asList(reflection.topics).forEach(addConcept);

    const learnedPoints = [
      ...asList(reflection.keyPoints),
      ...asList(reflection.learned),
      ...asList(reflection.gained)
    ];
    learnedPoints.forEach(value => {
      const text = String(value || '').trim();
      if (text && text.length <= 64) addConcept(text);
    });

    const factsByConcept = new Map();
    passages.forEach(item => {
      const concept = chooseAnswer(item.sentence, explicitConcepts);
      if (!concept || blockedConcepts.has(normalize(concept))) return;
      const key = normalize(concept);
      if (!factsByConcept.has(key)) factsByConcept.set(key, { ...item, concept });
    });

    const facts = Array.from(factsByConcept.values());
    const wanted = Math.max(1, Math.min(30, Math.floor(Number(count) || 10)));
    const questions = [];
    const seenConcepts = new Set();

    facts.forEach((item, factIndex) => {
      if (questions.length >= wanted) return;
      const conceptKey = normalize(item.concept);
      if (seenConcepts.has(conceptKey)) return;

      const distractors = facts
        .filter(candidate =>
          normalize(candidate.concept) !== conceptKey &&
          !containsPhrase(candidate.sentence, item.concept) &&
          !containsPhrase(item.sentence, candidate.concept)
        )
        .sort((a, b) => {
          const aSource = a.source === item.source ? 0 : 1;
          const bSource = b.source === item.source ? 0 : 1;
          return aSource - bSource ||
            Math.abs(a.sentence.length - item.sentence.length) -
            Math.abs(b.sentence.length - item.sentence.length);
        });

      const selectedDistractors = [];
      const usedDistractorConcepts = new Set();
      for (const candidate of distractors) {
        const key = normalize(candidate.concept);
        if (usedDistractorConcepts.has(key)) continue;
        if (selectedDistractors.some(existing => normalize(existing.sentence) === normalize(candidate.sentence))) continue;
        usedDistractorConcepts.add(key);
        selectedDistractors.push(candidate);
        if (selectedDistractors.length === 3) break;
      }
      if (selectedDistractors.length !== 3) return;

      const description = makeDescription(item.sentence, item.concept);
      if (!description) return;
      const correctAnswer = item.concept;
      const rawOptions = [correctAnswer, ...selectedDistractors.map(candidate => candidate.concept)];
      const options = shuffled(rawOptions, item.source + ':' + item.location + ':' + factIndex + ':' + item.sentence);
      const correctOption = options.findIndex(option => normalize(option) === normalize(correctAnswer));
      const prompt = 'Which concept is best described by this statement? “' + description + '”';
      const question = {
        prompt,
        question: prompt,
        answer: correctAnswer,
        concept: item.concept,
        options,
        correctOption,
        explanation: item.sentence,
        source: item.source,
        location: item.location,
        citation: item.citation,
        materialId: item.materialId,
        type: 'objective',
        qualityVersion: 2
      };

      if (!isObjectiveQuestion(question)) return;
      questions.push(question);
      seenConcepts.add(conceptKey);
    });

    return questions;
  }

  return { buildObjectiveQuestions, isObjectiveQuestion, extractDocumentQuestions, selectDocumentQuestions, documentQuestionId, assessmentPattern, buildAssessmentStyleProfile, selectDistributedSourceFacts, sourcePassages, normalize };
});
