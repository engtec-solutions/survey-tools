Feature: Blocks of cells in the browser
  As a surveyor
  I want to select cells with the mouse and the keyboard as I do in Excel
  So that I can copy, move and clear them together

  # In the blocks below a | is the tab between two spreadsheet cells. A place is a row and a column, from 0.

  Scenario: A block is dragged, copied and pasted somewhere else
    Given I open the "bowditch" tool with the example "link-traverse"
    When I drag from 1,2 to 2,3
    Then the selected block is 2 by 2
    And the cursor is in "rows.1.angle"
    When I press "Ctrl+c"
    Then the clipboard has:
      """
      228°46′57″|135.166
      130°17′36″|126.166
      """
    When I select "rows.3.angle"
    Then no block is selected
    When I press "Ctrl+v"
    Then the cell "rows.3.angle" holds "228°46′57″"
    And the cell "rows.4.dist" holds "126.166"
    And the cursor is in "rows.3.angle"
    When I press "Ctrl+z"
    Then the cell "rows.3.angle" holds "232°23′47″"
    And the cell "rows.4.dist" holds "134.105"

  Scenario: Shift and the arrow keys select a block
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.name"
    And I press "Shift+ArrowDown"
    And I press "Shift+ArrowRight"
    And I press "Shift+ArrowRight"
    Then the selected block is 2 by 3
    When I press "Shift+ArrowUp"
    Then the selected block is 1 by 3
    When I press "Ctrl+Shift+ArrowDown"
    Then the selected block is 5 by 3
    When I press "Escape"
    Then no block is selected
    And the cell "rows.1.name" holds "T1"
    When I press "ArrowRight"
    Then the cursor is in "rows.1.angle"

  Scenario: Shift and a click select a block, and a row number and a title select a row and a column
    Given I open the "bowditch" tool with the example "link-traverse"
    When I click 1,0
    And I Shift+click 3,3
    Then the selected block is 3 by 4
    When I click the number of row 2
    Then the selected block is 1 by 4
    When I Shift+click the number of row 4
    Then the selected block is 3 by 4
    When I click the title "Observed angle"
    Then the selected block is 6 by 1
    When I press "Ctrl+a"
    Then the selected block is 6 by 4

  Scenario: The whole table is copied and pasted into a new traverse
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.2.angle"
    And I press "Ctrl+a"
    And I press "Ctrl+c"
    And I press "Delete"
    Then the cell "rows.2.angle" holds ""
    And the cell "rows.0.name" holds ""
    When I press "Ctrl+v"
    Then the results show "1 in 56 825"

  Scenario: Cut and Delete are one step to undo
    Given I open the "bowditch" tool with the example "link-traverse"
    When I drag from 1,2 to 3,3
    And I press "Ctrl+x"
    Then the clipboard has:
      """
      228°46′57″|135.166
      130°17′36″|126.166
      232°23′47″|145.020
      """
    And the cell "rows.1.angle" holds ""
    And the cell "rows.3.dist" holds ""
    When I press "Ctrl+z"
    Then the cell "rows.1.angle" holds "228°46′57″"
    And the cell "rows.3.dist" holds "145.020"
    When I drag from 1,2 to 2,3
    And I press "Delete"
    Then the cell "rows.2.dist" holds ""
    When I press "Ctrl+z"
    Then the cell "rows.1.angle" holds "228°46′57″"
    And the cell "rows.2.dist" holds "126.166"

  Scenario: A block is pasted at the top left of the selected block
    Given I open the "bowditch" tool with the example "link-traverse"
    When I drag from 4,3 to 2,2
    And I paste this block in the selected cell:
      """
      90 00 00|50.5
      """
    Then the cell "rows.2.angle" holds "90°00′00″"
    And the cell "rows.2.dist" holds "50.500"
    And the cell "rows.4.dist" holds "134.105"

  Scenario: Typing in a selected block replaces the value of the cell with the cursor
    Given I open the "bowditch" tool with the example "link-traverse"
    When I drag from 1,3 to 3,3
    And I type "99.5"
    Then no block is selected
    When I press "Enter"
    Then the cell "rows.1.dist" holds "99.500"
    And the cell "rows.2.dist" holds "126.166"

  Scenario: A value that is being typed is not lost, and Ctrl+A selects its text first
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.dist"
    And I type "99.5"
    And I press "Ctrl+a"
    Then no block is selected
    When I press "Shift+ArrowDown"
    And I press "Ctrl+c"
    Then the clipboard has:
      """
      99.500
      126.166
      """

  Scenario: F2 and Escape work as before
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.dist"
    And I press "F2"
    And I type "9"
    Then the cell "rows.1.dist" holds "135.1669"
    When I press "Escape"
    Then the cell "rows.1.dist" holds "135.166"

  Scenario: Results are copied as numbers that a spreadsheet can read
    Given I open the "bowditch" tool with the example "link-traverse"
    When I open the tab "Corrections"
    And I drag over the results from 0,0 to 1,3
    Then the selected block is 2 by 4
    When I drag over the results from 1,4 to 1,5
    And I press "Ctrl+c"
    Then the clipboard has:
      """
      133.7935|-19.2131
      """
