const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../lecture-intelligence.js');
const core = global.window.eduLectureIntelligenceCore;

test('extractive lecture summary keeps page and slide source locations',()=>{
  const transcript='[SOURCE: CSC 201 slides.pdf]\n[PAGE 1]\nDatabase systems organise data so that users can retrieve and update information reliably. Normalisation reduces data duplication and prevents update anomalies in relational database tables.\n[SLIDE 4]\nA functional dependency describes how one attribute determines another attribute in a relational database.';
  const result=core.summarizeLecture(transcript,6);
  assert.ok(result.keyPoints.length>=2);
  assert.ok(result.keyPoints.some(point=>point.location.includes('Page 1')));
  assert.ok(result.keyPoints.some(point=>point.location.includes('Slide 4')));
  assert.ok(result.keyPoints.every(point=>transcript.includes(point.text)));
});

test('VTT cleanup removes cue numbers and time ranges but retains spoken words',()=>{
  const cleaned=core.cleanTranscript('WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nA database schema describes how stored information is organised.\n\n2\n00:00:04.000 --> 00:00:08.000\nNormalisation reduces duplication in relational database tables.');
  assert.doesNotMatch(cleaned,/WEBVTT|00:00:01|-->/);
  assert.match(cleaned,/database schema/);
  assert.match(cleaned,/Normalisation reduces duplication/);
});

test('OCR image bullet lines can become source-labelled lecture points',()=>{
  const text='[SOURCE: photographed-slide.png]\n• Arrays store values in an ordered sequence\n• Linked lists connect nodes through references';
  const result=core.summarizeLecture(text,6);
  assert.equal(result.keyPoints.length,2);
  assert.ok(result.keyPoints.every(point=>point.location.includes('photographed-slide.png')));
  assert.ok(result.keyPoints.some(point=>point.text.includes('Arrays store values')));
});

test('short or unreadable material does not produce invented points',()=>{
  const result=core.summarizeLecture('[SOURCE: poor-photo.png]\nunclear text 123');
  assert.deepEqual(result.keyPoints,[]);
});

test('only secure Google source links are accepted as references',()=>{
  assert.equal(core.validateGoogleSource('https://drive.google.com/file/d/abc/view'),'https://drive.google.com/file/d/abc/view');
  assert.equal(core.validateGoogleSource(''),'');
  assert.throws(()=>core.validateGoogleSource('http://drive.google.com/file/d/abc'));
  assert.throws(()=>core.validateGoogleSource('https://example.com/recording'));
});

test('restored lecture source links are revalidated before becoming clickable',()=>{
  const fs=require('node:fs');
  const source=fs.readFileSync(require.resolve('../lecture-intelligence.js'),'utf8');
  const start=source.indexOf('function sourceLinkMarkup(value)');
  const end=source.indexOf('function renderCourseSection',start);
  const renderer=source.slice(start,end);
  assert.ok(renderer.includes('validateGoogleSource(value)'));
  assert.ok(renderer.includes('catch{return'));
  assert.ok(renderer.includes('escapeHtml(validated)'));
  assert.ok(renderer.includes('rel="noopener noreferrer"'));
  assert.throws(()=>core.validateGoogleSource('javascript:alert(1)'));
  assert.throws(()=>core.validateGoogleSource('https://example.com/'));
  assert.throws(()=>core.validateGoogleSource('https://user:pass@drive.google.com/file/d/abc/view'));
});

test('major points are selected from exact source sentences rather than rewritten claims',()=>{
  const sentences=[
    'Relational database normalisation reduces repeated information across connected database tables.',
    'A primary key uniquely identifies each row in a relational database table.',
    'A foreign key links a row in one database table to a matching row in another table.'
  ];
  const result=core.summarizeLecture(sentences.join(' '),5);
  assert.ok(result.keyPoints.length>0);
  for(const point of result.keyPoints)assert.ok(sentences.some(sentence=>sentence.includes(point.text)||point.text.includes(sentence)));
});

test('recorded lecture notes expose AI summaries through the configured intelligence client', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../lecture-intelligence.js'), 'utf8');
  assert.ok(source.includes('data-lecture-action="ai-summary"'));
  assert.ok(source.includes('root.eduIntelligenceClient?.summarizeLecture'));
  assert.ok(source.includes('record.aiSummary=finalResult.summary'));
  assert.ok(source.includes('Review this AI-generated summary against the original lecture material.'));
});


test('PDF text items are separated into reading lines using their baseline positions',()=>{
  const extracted=core.extractPdfTextItems([
    {str:'DATA STRUCTURE AND ALGORITHM 97',transform:[1,0,0,10,20,780],hasEOL:true},
    {str:'Unit 3: Queue',transform:[1,0,0,10,20,750],hasEOL:true},
    {str:'A queue stores elements in',transform:[1,0,0,10,20,720]},
    {str:'first-in-first-out order.',transform:[1,0,0,10,20,720],hasEOL:true}
  ]);
  assert.equal(extracted,'DATA STRUCTURE AND ALGORITHM 97\nUnit 3: Queue\nA queue stores elements in first-in-first-out order.');
});

test('text cleanup removes repeated PDF headers and reading-time labels but retains unit structure',()=>{
  const cleaned=core.cleanTranscript([
    'DATA STRUCTURE AND ALGORITHM 97',
    'Abstract Data Types (ADT)',
    'Unit 3: Queue',
    'Reading time: 1 Min',
    'Main Content',
    'A queue stores elements in first-in-first-out order.'
  ].join('\n'));
  assert.doesNotMatch(cleaned,/DATA STRUCTURE AND ALGORITHM|Abstract Data Types|Reading time|Main Content/);
  assert.match(cleaned,/\[SECTION: Unit 3 — Queue\]/);
  assert.match(cleaned,/A queue stores elements/);
});

test('long lecture text is split below the request limit without losing any characters',()=>{
  const source=Array.from({length:80},(_,index)=>'[PAGE '+(index+1)+']\n'+('Topic '+index+' explains the important operation and its implementation. ').repeat(4)).join('\n\n');
  const chunks=core.splitLectureText(source,1000);
  assert.ok(chunks.length>1);
  assert.ok(chunks.every(chunk=>chunk.length<=1000));
  assert.equal(chunks.join(''),source);
});

test('long-document key points are spread across the full transcript instead of only its highest-scoring opening',()=>{
  const terms=['antelope','bracket','copper','dolphin','emerald','forest','galaxy','harbour','island','jasmine','kernel','lantern','mountain','nectar','orbit','pyramid','quartz','rocket','saffron','tunnel','utopia','velvet','willow','xenon','yellow','zephyr','anchor','bamboo','canyon','diamond'];
  const source=terms.map((term,index)=>{
    const n=index+1;
    return '[PAGE '+n+']\n'+term+'label'+n+' maps '+term+'object'+n+' into '+term+'record'+n+' while '+term+'operation'+n+' preserves unique values for retrieval.';
  }).join('\n\n');
  const result=core.summarizeLecture(source,24);
  assert.equal(result.keyPoints.length,24);
  const pages=result.keyPoints.map(point=>Number(point.page));
  assert.ok(Math.min(...pages)<=5);
  assert.ok(Math.max(...pages)>=26);
  assert.ok(new Set(pages).size>=20);
});
