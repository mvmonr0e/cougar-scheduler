const service = require('./degreePlanningService');

const plan = {
  degree_plan: [{ semester_number: 1, courses: [{ course_code: 'COSC 1336', course_name: 'Intro', credits: 3 }] }]
};
const req = { major: 'Computer Science', credits: 120 };

test.each([['object', plan], ['string', JSON.stringify(plan)]])('parses %s response', (_, response) => {
  expect(service.parseAIResponse({ response }, req)).toEqual({
    degreePlan: {
      major: 'Computer Science',
      totalCredits: 120,
      semesters: [{ semester: 1, courses: [{ code: 'COSC 1336', name: 'Intro', credits: 3 }] }]
    }
  });
});

test('rejects response without degree_plan', () => {
  expect(() => service.parseAIResponse({ response: {} }, req)).toThrow('missing degree_plan');
});

test('rejects empty degree_plan', () => {
  expect(() => service.parseAIResponse({ response: { degree_plan: [] } }, req)).toThrow('empty degree_plan');
});
