const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../study-quiz-core.js');

const facts = [
  'Arrays store values in an ordered sequence.',
  'Linked lists connect nodes through references.',
  'Stacks follow last in first out order.',
  'Queues follow first in first out order.'
];
const concepts = ['Arrays', 'Linked lists', 'Stacks', 'Queues'];
const text = facts.join(' ');

test('objective builder creates conceptual MCQs with four relevant concept choices', () => {
  const questions = core.buildObjectiveQuestions(
    { reflection: { topics: concepts } },
    [{ id: 'material-1', name: 'CSC 201 notes.pdf', text, location: 'Page 2' }],
    concepts,
    10
  );

  assert.equal(questions.length, 4);
  for (const question of questions) {
    assert.equal(question.options.length, 4);
    assert.equal(new Set(question.options.map(core.normalize)).size, 4);
    assert.equal(question.type, 'objective');
    assert.equal(question.qualityVersion, 2);
    assert.ok(Number.isInteger(question.correctOption));
    assert.equal(core.normalize(question.options[question.correctOption]), core.normalize(question.answer));
    assert.match(question.prompt, /^Which concept is best described by this statement\? “.+”$/);
    assert.doesNotMatch(question.prompt, /complete this statement|_{3,}/i);
    assert.ok(question.options.every(option => concepts.includes(option)));
    assert.ok(question.options.every(option => option.length <= 64 && !/[.!?]/.test(option)));
    assert.equal(question.source, 'CSC 201 notes.pdf');
    assert.equal(question.location, 'Page 2');
    assert.ok(facts.includes(question.explanation));
  }
});

test('objective builder never fabricates distractors when three distinct concepts are unavailable', () => {
  const questions = core.buildObjectiveQuestions(
    { reflection: { topics: ['Arrays'] } },
    [{ name: 'Short note', text: 'Arrays store values in an ordered sequence.' }],
    ['Arrays'],
    10
  );
  assert.deepEqual(questions, []);
});

test('objective question validation rejects malformed, duplicate and legacy fill-in-the-blank payloads', () => {
  const valid = {
    qualityVersion: 2,
    prompt: 'Which concept is best described by this statement? “stores values in an ordered sequence”',
    answer: 'Arrays',
    options: concepts,
    correctOption: 0
  };
  assert.equal(core.isObjectiveQuestion(valid), true);
  assert.equal(core.isObjectiveQuestion({ ...valid, options: ['Arrays', 'Queues', 'Queues', 'Stacks'] }), false);
  assert.equal(core.isObjectiveQuestion({ ...valid, options: ['Arrays', 'Queues', 'Stacks'] }), false);
  assert.equal(core.isObjectiveQuestion({ ...valid, correctOption: 4 }), false);
  assert.equal(core.isObjectiveQuestion({ ...valid, qualityVersion: undefined }), false);
  assert.equal(core.isObjectiveQuestion({
    prompt: 'Which term best completes this statement from your course material? “_____ store values in an ordered sequence.”',
    options: concepts,
    answer: 'Arrays',
    correctOption: 0,
    type: 'objective'
  }), false);
});

test('section labels are retained only as citations and never promoted into quiz concepts', () => {
  const source = facts.join(' ');
  const questions = core.buildObjectiveQuestions(
    { reflection: {} },
    [{
      name: 'Algorithms notes',
      text: source,
      index: { chunks: [{ start: 0, end: source.length, page: 2, section: 'publication' }] }
    }],
    concepts,
    5
  );

  assert.ok(questions.some(question => core.normalize(question.concept) === 'arrays'));
  assert.ok(questions.every(question => core.normalize(question.concept) !== 'publication'));
});

test('source text and page or slide attribution remain attached to generated questions', () => {
  const question = core.buildObjectiveQuestions(
    { reflection: {} },
    [{
      name: 'Lecture slides.pptx',
      text,
      index: { chunks: [{ start: 0, end: text.length, slide: 4 }] }
    }],
    concepts,
    1
  )[0];

  assert.ok(question);
  assert.equal(question.location, 'Slide 4');
  assert.equal(question.explanation, facts[0]);
  assert.match(question.citation, /Lecture slides\.pptx/);
});

test('course cover text and repository legal notices are excluded from questions and options', () => {
  const noisyMaterial = [
    'DATA STRUCTURE AND ALGORITHM CSC 317',
    'DATA STRUCTURE AND ALGORITHM 4',
    'By using the content of this publication, the users accept to be bound by the terms of use of the CODL Unilorin Open Access Repository (OAR).',
    'DATA STRUCTURE AND ALGORITHM iii Content Authoring Course Module 4 Team Oluwasago S.',
    ...facts
  ].join('\n');
  const questions = core.buildObjectiveQuestions(
    {
      courseName: 'DATA STRUCTURE AND ALGORITHM',
      courseCode: 'CSC 317',
      reflection: { topics: concepts }
    },
    [{ name: 'CSC 317 course material.pdf', text: noisyMaterial }],
    ['DATA STRUCTURE AND ALGORITHM CSC 317', ...concepts],
    10
  );

  assert.equal(questions.length, 4);
  for (const question of questions) {
    const content = [question.prompt, ...question.options, question.explanation].join(' ').toLocaleLowerCase();
    assert.doesNotMatch(content, /publication|open access repository|terms of use|content authoring course|oluwasago|csc 317/);
    assert.doesNotMatch(question.prompt, /data structure and algorithm/i);
    assert.ok(question.options.every(option => concepts.includes(option)));
  }
});

test('a source made only of course headings and legal boilerplate produces no quiz', () => {
  const material = [
    'DATA STRUCTURE AND ALGORITHM CSC 317',
    'DATA STRUCTURE AND ALGORITHM 4',
    'By using the content of this publication, the users accept to be bound by the terms of use of the CODL Unilorin Open Access Repository (OAR).',
    'DATA STRUCTURE AND ALGORITHM iii Content Authoring Course Module 4 Team Oluwasago S.'
  ].join('\n');
  const questions = core.buildObjectiveQuestions(
    { courseName: 'DATA STRUCTURE AND ALGORITHM', courseCode: 'CSC 317', reflection: {} },
    [{ name: 'Front matter.pdf', text: material }],
    [],
    10
  );
  assert.deepEqual(questions, []);
});

test('clear definitions can produce concept questions even when topic tags were not entered', () => {
  const questions = core.buildObjectiveQuestions(
    { reflection: {} },
    [{ name: 'Computer science notes', text }],
    [],
    4
  );

  assert.equal(questions.length, 4);
  assert.ok(questions.some(question => core.normalize(question.concept) === 'arrays'));
  assert.ok(questions.some(question => core.normalize(question.concept) === 'linked lists'));
});


test('document question extraction uses actual self-assessment questions and preserves page citations',()=>{
  const questions=core.extractDocumentQuestions([{
    id:'material-1',
    name:'CSC 317 course notes.pdf',
    text:[
      '[SOURCE: CSC 317 course notes.pdf]',
      '[PAGE 104]',
      '[SECTION: Unit 3: Queue]',
      'Self-Assessment Questions',
      '1. What are the basic operations performed on a queue?',
      '2. Explain how enqueue and dequeue operations work.',
      '[PAGE 105]',
      '3. Trace the queue after inserting A, B and C, then removing one item.'
    ].join('\n')
  }],10);

  assert.equal(questions.length,3);
  assert.equal(questions[0].question,'What are the basic operations performed on a queue?');
  assert.equal(questions[0].questionKind,'question');
  assert.equal(questions[1].question,'Explain how enqueue and dequeue operations work.');
  assert.equal(questions[1].questionKind,'task');
  assert.equal(questions[2].question,'Trace the queue after inserting A, B and C, then removing one item.');
  assert.equal(questions[0].location,'Page 104 · Unit 3: Queue');
  assert.equal(questions[2].location,'Page 105 · Unit 3: Queue');
  assert.equal(questions[0].citation,'CSC 317 course notes.pdf · Page 104 · Unit 3: Queue');
  assert.equal(questions[0].fromDocument,true);
});

test('document question extraction finds assignments and practical programming tasks',()=>{
  const questions=core.extractDocumentQuestions([{
    name:'Programming exercises.pdf',
    text:[
      '[PAGE 32]',
      'Assignment',
      '1. Write a program to implement a stack using an array.',
      '2. Compare a singly linked list with a doubly linked list.',
      '3. Draw a binary search tree for the supplied sequence of values.'
    ].join('\n')
  }]);

  assert.equal(questions.length,3);
  assert.match(questions[0].question,/Write a program to implement a stack/);
  assert.equal(questions[0].questionKind,'task');
  assert.match(questions[1].question,/Compare a singly linked list/);
  assert.match(questions[2].question,/Draw a binary search tree/);
});

test('course-cover pages, author credits and repository legal notices never become source questions',()=>{
  const material=[
    '[PAGE 1]',
    'DATA STRUCTURE AND ALGORITHM CSC 317',
    'Published by the Centre for Open and Distance Learning, University of Ilorin, Nigeria.',
    'E-mail: codl@unilorin.edu.ng Website: https://uilcodl.unilorin.edu.ng First Printed: 2021 Reprint: 2025.',
    'This publication is available in Open Access under the Attribution-ShareAlike-4.0 license.',
    'By using the content of this publication, the users accept to be bound by the terms of use of the CODL Unilorin Open Access Repository.',
    'DATA STRUCTURE AND ALGORITHM iii Content Authoring Course Development Team Oluwasago S. Ayodeji, Ph.D.'
  ].join('\n');

  assert.deepEqual(core.extractDocumentQuestions([{name:'CSC 317.pdf',text:material}]),[]);
});

test('ordinary definitions and generic AI prompts are not mistaken for questions in the source',()=>{
  const material=[
    '[PAGE 18]',
    'A queue is an abstract data type that stores elements in a first-in-first-out order.',
    'The following are the basic operations performed on a queue.',
    'Using the cited passage, explain the idea in your own words, give an example from your course and state why it matters.',
    'Explain this idea from your course material in your own words.'
  ].join('\n');

  assert.deepEqual(core.extractDocumentQuestions([{name:'CSC 317.pdf',text:material}]),[]);
});

test('source question extraction de-duplicates repeated question text across pages and files',()=>{
  const sources=[
    {name:'Notes A.pdf',text:'[PAGE 5]\nSelf-Assessment Questions\n1. Define a queue and state its main property.'},
    {name:'Notes B.pdf',text:'[PAGE 12]\nReview Questions\n1. Define a queue and state its main property.'}
  ];
  const questions=core.extractDocumentQuestions(sources);
  assert.equal(questions.length,1);
  assert.equal(questions[0].question,'Define a queue and state its main property.');
});


test('bracketed SAQ labels and unpunctuated question stems are extracted from course PDFs',()=>{
  const questions=core.extractDocumentQuestions([{
    name:'CSC 317 notes.pdf',
    text:[
      '[PAGE 108]',
      '[SECTION: Unit 3: Queue]',
      '[SAQ2] What are the basic operations performed on a queue',
      '[SAQ3] Explain the difference between enqueue and dequeue.'
    ].join('\n')
  }]);

  assert.equal(questions.length,2);
  assert.equal(questions[0].question,'What are the basic operations performed on a queue');
  assert.equal(questions[1].question,'Explain the difference between enqueue and dequeue.');
});


test('Unilorin Tutor Marked Assessment Questions are extracted as source questions, including short stems',()=>{
  const questions=core.extractDocumentQuestions([{
    name:'CSC 317_CSC 301.pdf',
    text:[
      '[PAGE 49]',
      'Tutor Marked Assessment Questions',
      'Define Data Structure.',
      'Enumerate two (2) categories of Data Structures.',
      'What are Data Types?',
      'State the two types of non-primitive data types.',
      'Enumerate Linear Data Structure.',
      '[PAGE 115]',
      'Tutor Marked Assessment Questions',
      'What is ADT Queue?',
      'Enumerate the operations on queue.',
      'Implement the operations on queue using Array.',
      'Implement the operations on queue using linked list.',
      'List three applications of queue.',
      '[PAGE 234]',
      'Tutor Marked Assessment Questions',
      'What is a Binary Search Tree.',
      'State the properties of a BST.',
      'Enumerate the operations on a BST.'
    ].join('\n')
  }]);

  assert.equal(questions.length,13);
  assert.ok(questions.some(item=>item.question==='Define Data Structure.'));
  assert.ok(questions.some(item=>item.question==='What are Data Types?'));
  assert.ok(questions.some(item=>item.question==='What is ADT Queue?'));
  assert.ok(questions.some(item=>item.question==='Implement the operations on queue using linked list.'));
  assert.ok(questions.some(item=>item.question==='What is a Binary Search Tree.'));
  assert.ok(questions.every(item=>item.fromDocument===true));
  assert.ok(questions.some(item=>item.location.includes('Page 49')),JSON.stringify(questions.map(item=>({question:item.question,location:item.location,section:item.section}))));
  assert.ok(questions.some(item=>item.location.includes('Page 115')),JSON.stringify(questions.map(item=>({question:item.question,location:item.location,section:item.section}))));
  assert.ok(questions.some(item=>item.location.includes('Page 234')),JSON.stringify(questions.map(item=>({question:item.question,location:item.location,section:item.section}))));
});

test('numbered Unilorin self-assessment prompts are retained even when short or missing a question mark',()=>{
  const questions=core.extractDocumentQuestions([{
    name:'CSC 317_CSC 301.pdf',
    text:[
      '[PAGE 115]',
      'Self-Assessment Questions',
      '1. Define Queue',
      '2. Expound the operations on',
      'Queue.',
      '3. Highlight the operations on Simple',
      'Queue.',
      '4. Illustrate simple implementation of',
      'Queue.'
    ].join('\n')
  }]);

  assert.equal(questions.length,4);
  assert.ok(questions.some(item=>item.question==='Define Queue'));
  assert.ok(questions.some(item=>item.question==='Expound the operations on Queue.'),JSON.stringify(questions.map(item=>item.question)));
});

test('practice question selection rotates to unused document questions before repeating previous sets',()=>{
  const bank=Array.from({length:12},(_,index)=>({
    question:'Question number '+(index+1)+' asks students to explain the relevant data structure.',
    prompt:'Question number '+(index+1)+' asks students to explain the relevant data structure.',
    source:'CSC 317_CSC 301.pdf',
    location:'Page '+(40+index),
    fromDocument:true
  }));
  const first=core.selectDocumentQuestions(bank,4,[],()=>0);
  const firstIds=first.map(core.documentQuestionId);
  const second=core.selectDocumentQuestions(bank,4,firstIds,()=>0);
  const secondIds=second.map(core.documentQuestionId);

  assert.equal(first.length,4);
  assert.equal(second.length,4);
  assert.equal(new Set([...firstIds,...secondIds]).size,8);
  assert.ok(secondIds.every(id=>!firstIds.includes(id)));
  assert.deepEqual(core.selectDocumentQuestions(bank,20,[],()=>0),bank);
});

test('Tutor Marked Assessment heading embedded after text is recognised as a question section',()=>{
  const questions=core.extractDocumentQuestions([{
    name:'CSC 317_CSC 301.pdf',
    text:'[PAGE 49]\\nEnd of module summary. Tutor Marked Assessment Questions Define Data Structure. What are Data Types?'
  }]);
  assert.equal(questions.length,2);
  assert.ok(questions.some(item=>item.question==='Define Data Structure.'));
  assert.ok(questions.some(item=>item.question==='What are Data Types?'));
});
