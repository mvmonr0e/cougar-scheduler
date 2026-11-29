// Bindings come from worker.js (globalThis.CF_ENV); only available under wrangler, not plain node
const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'; // on the Workers AI JSON mode list

// Only the fields the frontend renders; major and total credits come from the request
const COURSE_SCHEMA = {
  type: 'object',
  properties: {
    course_code: { type: 'string' },
    course_name: { type: 'string' },
    credits: { type: 'number' }
  },
  required: ['course_code', 'course_name', 'credits']
};

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    degree_plan: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        properties: {
          semester_number: { type: 'number' },
          courses: { type: 'array', minItems: 1, items: COURSE_SCHEMA }
        },
        required: ['semester_number', 'courses']
      }
    }
  },
  required: ['degree_plan']
};

class DegreePlanningService {
  get env() {
    if (!globalThis.CF_ENV) throw new Error('Cloudflare bindings unavailable; run under wrangler');
    return globalThis.CF_ENV;
  }

  /**
   * Generate a degree plan from AI Search context + Workers AI (JSON mode)
   */
  async generateDegreePlan({ major, credits, preferences, currentCourses }) {
    try {
      //console.log(`🎓 Generating degree plan for major: ${major}`);
      const context = await this.retrieveContext({ major });
      const messages = this.buildPrompt({ major, credits, preferences, currentCourses, context });
      const aiResponse = await this.callAIModel(messages);
      return this.parseAIResponse(aiResponse, { major, credits });
    } catch (error) {
      console.error('❌ Error in generateDegreePlan:', error);
      throw new Error(`Failed to generate degree plan: ${error.message}`);
    }
  }

  /**
   * Retrieve degree requirement chunks from the AI Search instance
   */
  async retrieveContext({ major }) {
    const name = this.env.AI_SEARCH_INSTANCE;
    if (!name) throw new Error('AI_SEARCH_INSTANCE is not set');

    const result = await this.env.AI_SEARCH.get(name).search({
      query: `University of Houston ${major} degree requirements, required courses, prerequisites, catalog`,
      ai_search_options: { retrieval: { max_num_results: 10 } }
    });

    const chunks = result?.chunks || [];
    if (chunks.length === 0) throw new Error(`AI Search returned no content for ${major}`);
    //console.log(`🔎 Retrieved ${chunks.length} chunks from AI Search`);

    return chunks.map(c => `[${c.item?.key || 'source'}]\n${c.text}`).join('\n\n');
  }

  /**
   * Build chat messages for the model
   */
  buildPrompt({ major, credits, preferences, currentCourses, context }) {
    const completed = currentCourses.length > 0 ? currentCourses.join(', ') : 'none';
    const prefs = Object.keys(preferences).length > 0 ? JSON.stringify(preferences) : 'none';

    return [
      {
        role: 'system',
        content: `You are a University of Houston degree planning expert. Build a semester-by-semester degree plan using ONLY courses, codes, names, credits and prerequisites found in the provided catalog context. Never invent courses. Respect prerequisite order, skip completed courses, and keep each semester around 12-17 credits.

"degree_plan" MUST NOT be empty: include one entry per semester (normally 8 for a 120-credit degree) until the required credit total is reached, and every semester must list its courses. If the catalog context is incomplete, still build the full plan from the courses it does contain.`
      },
      {
        role: 'user',
        content: `Major: ${major}
Total credits required: ${credits}
Completed courses: ${completed}
Preferences: ${prefs}

Catalog context:
${context}`
      }
    ];
  }

  /**
   * Call Workers AI with schema-enforced JSON output
   */
  async callAIModel(messages) {
    try {
      //console.log('🤖 Calling Workers AI model:', MODEL);
      const response = await this.env.AI.run(MODEL, {
        messages,
        response_format: { type: 'json_schema', json_schema: PLAN_SCHEMA },
        max_tokens: 8000,
        temperature: 0.2
      });
      // testing: dump raw model output to the wrangler dev / wrangler tail console
      // console.log('✅ AI model response:', JSON.stringify(response, null, 2));
      return response;
    } catch (error) {
      console.error('❌ Workers AI Error:', error);
      throw new Error(`AI model request failed: ${error.message}`);
    }
  }

  /**
   * Parse the JSON-mode response into the app's degreePlan format
   */
  parseAIResponse(aiResponse, { major, credits }) {
    try {
      const raw = aiResponse?.response;
      // docs show response as an object in JSON mode, but some models return a string
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;

      if (!Array.isArray(parsed?.degree_plan)) {
        throw new Error('Invalid response structure: missing degree_plan');
      }
      // JSON mode may not enforce minItems, so reject an empty plan here instead of returning 200
      if (parsed.degree_plan.length === 0) {
        throw new Error('Model returned an empty degree_plan; try again or check the AI Search content');
      }

      return {
        degreePlan: {
          major,
          totalCredits: credits,
          semesters: parsed.degree_plan.map(sem => ({
            semester: sem.semester_number,
            courses: sem.courses.map(course => ({
              code: course.course_code,
              name: course.course_name,
              credits: course.credits
            }))
          }))
        }
      };
    } catch (error) {
      console.error('Error parsing AI response:', error);
      throw new Error(`Failed to parse AI response: ${error.message}`);
    }
  }
}

module.exports = new DegreePlanningService();
