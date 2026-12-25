// SPDX-License-Identifier: MIT OR Apache-2.0
// Copyright 2026 Andrew Briscoe and the fabulartor contributors

import { createRoot } from "react-dom/client";
import { Form } from "./Form";
import "./form.css";

createRoot(document.getElementById("root") as HTMLElement).render(<Form />);
