Feature: Traverse files and undo
  As a surveyor
  I want to save, open and change my work without fear
  So that nothing I enter is lost

  Scenario Outline: A file is the same after it is opened and saved
    Given the example "<example>"
    Then saving gives the same traverse as the file

    Examples:
      | example       |
      | link-traverse |
      | loop-traverse |

  Scenario: The chosen limits are saved only when they are not the usual ones
    Given the example "link-traverse"
    Then the saved file has no "min_ratio"
    When I enter "5000" in "settings.min_ratio"
    Then the saved file has "min_ratio" 5000

  Scenario: The limits of the least squares tests are saved in the same way
    Given the example "link-traverse"
    Then the saved file has no "chi_squared_percent"
    And the saved file has no "residual_limit"
    When I enter "1" in "settings.chi_squared_percent"
    And I enter "3" in "settings.residual_limit"
    Then the saved file has "chi_squared_percent" 1
    And the saved file has "residual_limit" 3

  Scenario: A new traverse can be undone
    Given the example "link-traverse"
    When I start a new traverse
    And I undo
    Then "rows.1.name" still holds "T1"
    When I redo
    Then the traverse is "blank"

  Scenario: The letters typed in one cell are one step to undo
    Given a new traverse
    When I type "1", "12" and "123" one after the other in "rows.0.dist"
    And I undo
    Then "rows.0.dist" still holds ""
