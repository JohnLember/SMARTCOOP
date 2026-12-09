import "dotenv/config";
import app from "./src/app.js";
import { startAutoCategorize } from "./src/modules/progression/progression.service.js";
import { startAutoDecideLoans } from "./src/modules/loanApplications/loanApplications.service.js";

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`SMARTCOOP API running on http://localhost:${PORT}`);
  startAutoCategorize();
  startAutoDecideLoans();
});
