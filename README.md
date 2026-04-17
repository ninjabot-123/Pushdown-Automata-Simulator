# 🧪 Pushdown Automata (PDA) Visualizer & Simulator

A highly interactive, visually stunning, and gamified web application for designing, simulating, and learning about Pushdown Automata. Built with vanilla HTML, CSS, and JavaScript, it makes understanding abstract machine theory accessible and engaging through a sleek, neon-lit laboratory interface.

## ✨ Core Features

- **✦ Builder:** A drag-and-drop visual canvas to design DPDA and NPDA state machines. Define accepting states, configure transitions intuitively, and visually layout your logic.
- **∑ Theory:** Interactive educational modules covering PDA theoretical foundations, formal definitions, and a gamified "Build-a-Tuple" feature that maps the 7-tuple components with instant feedback.
- **⬡ Simulator:** Step-by-step visual execution of your PDA. Features a horizontal tape tracker, a dynamic floating stack with push/pop flash animations, and actionable step logs so you can follow the computation frame by frame.
- **◈ Custom:** Quick-testing playground. Manually input definitions and run string tests without using the visual node canvas.
- **❖ Examples:** Pre-loaded classic PDA machines like `aⁿbⁿ`, standard Palindromes, and Odd-Length Palindromes to instantly explore correct mechanics.
- **⚡ Quiz:** Built-in assessments to test knowledge on machine states, stacks, and theoretical constraints.
- **🎮 Fun (Mini-Games):** A gamified application of PDA algorithms:
  - **🤿 Submarine Exploration (`aⁿbⁿ`):** The deeper you dive (pushing `a`), the darker the ocean gets. Surface perfectly by matching with `b` safely, or face a critical hull breach. Features smooth-scrolling depth tracking, atmospheric flavor texts, and ambient bubble simulations.
  - **🚀 Black Hole Voyage (`wwᴿ`):** A frantic escape from a singularity. Validate your palindrome approach properly! Failing the sequence subjects your spaceship to a violent, cinematic spaghettification animation into an event horizon.

## 🎨 UI/UX Highlights

- **Sci-Fi Laboratory Theme:** Gorgeous dark mode styling with vibrant neon accents (Cyan, Amber, Violet, Toxic Green).
- **Smooth Animations:** Dynamic push/pop stack badges, bouncing tape cursors, swaying sea grass, and shaking screen effects.
- **Responsive Layout:** Designed for desktop precision with full page-scrolling support, floating UI overlays (ghost tapes, floating stacks) to keep contexts visible without losing track of your states.
- **Light Mode:** Features a tailored, high-contrast palette for professional daytime usage.
- **Focus Mode:** A presentation-ready layout wrapper.

## 🚀 Easy Deployment

This project uses **zero build tools** and **zero dependencies**. It is a pure static frontend project.
 
### To run locally:
1. Simply double-click `index.html` to open it in any modern web browser.
2. (Optional) Run any simple local server:
   ```bash
   # If you use python:
   python -m http.server 8000
   
   # Or Node:
   npx serve .
   ```

### To deploy to the web:
You can host this for free on platforms like **GitHub Pages, Vercel, Netlify**, or **Render**.
* **GitHub Pages:** Just push this repository to GitHub, go to Settings -> Pages, and select your `main` branch.
* **Vercel / Netlify:** Drag and drop the `test_3` folder into their specific deployment zones, and your site is live instantly!

## 📂 Project Structure

```text
/
├── index.html     - Main entry point carrying the structural UI.
├── css/
│   ├── style.css  - Core layout, color system, and simulation logic styles.
│   └── games.css  - Specific stylesheets defining all gamified environments, sea scenes, space logic, and animations.
├── js/
│   ├── (main JS)  - Logic managing tabs, nodes, execution, and the stack.
│   └── games.js   - Dedicated game logic executing the simulated sub/spaceship behavior.
└── README.md
```
