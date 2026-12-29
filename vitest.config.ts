export default {
  test: {
    env: { ENABLE_LLM: "false" },
    testTimeout: 60000,
    hookTimeout: 120000,
  },
};
