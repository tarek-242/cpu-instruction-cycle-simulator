CPU Instruction Cycle Simulator
================================

HOW TO RUN
1. Keep index.html, style.css and script.js in the same folder.
2. Double-click index.html to open it in a modern browser.
3. Edit the example program if you want.
4. Click Load Program.
5. Click Next Step to move through Fetch, Decode, Execute and Store.
   Or click Run All to execute automatically. Click Pause to pause.
6. Click Reset to clear the CPU state.

FILES
- index.html: Website structure
- style.css: Dashboard design and responsive layout
- script.js: CPU registers, memory, instruction parser and execution logic

SIMULATED CPU
- 8-bit values (0 to 255)
- Four general-purpose registers: R0, R1, R2, R3
- 16 data-memory locations
- PC, IR, MAR and MDR
- ALU, zero flag, instruction cycle and execution log

INSTRUCTION SET
MOV R0, 5       Copy an immediate value or another register into a register
LOAD R0, 3      Load data-memory address 3 into R0
STORE R0, 3     Store R0 at data-memory address 3
ADD R0, R1      Add R1 to R0 (8-bit result)
SUB R0, R1      Subtract R1 from R0 (8-bit result)
JMP 2           Jump to instruction line/address 2 (zero-based)
JZ 2            Jump to instruction 2 if the zero flag is set
HLT             Halt the CPU

NOTES
- Blank lines and lines beginning with # are ignored.
- JMP and JZ targets refer to the zero-based instruction address after comments
  and blank lines have been removed.
- This is an educational simplified CPU model, not a hardware-accurate processor.
- STORE writes to data memory. Program instructions are displayed separately
  in the memory panel to keep the example program visible.
