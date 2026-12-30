Feature: The version and the report of a problem on the screen
  As a user of the tools
  I want to report a problem from the place where I see it
  So that it takes one minute and I know what I send

  Scenario Outline: The version is on every page
    Given I open the "<tool>" tool
    Then the version is shown

    Examples:
      | tool                |
      | bowditch            |
      | least-squares       |
      | grid-transformation |

  Scenario: The user sees the report, and GitHub opens with the same text
    Given I open the "bowditch" tool with the example "link-traverse"
    When the program has an error "A test error"
    And I report a problem
    And I write that "The ratio is wrong" happened
    Then the report has "Bowditch traverse: The ratio is wrong"
    And the report has "A test error"
    And the report has "station_ids"
    And the dialog says "Nothing is sent until you press Submit on GitHub"
    When I follow the link "Open the form on GitHub"
    Then GitHub is opened with what the report shows

  Scenario: The user leaves the data out
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I report a problem
    Then the report has "STN1"
    And the report has "Points to convert: 20"
    When I untick "Include my data"
    Then the report does not have "STN1"
    And the report does not have "Points to convert"

  Scenario: A report without a description is not opened
    Given I open the "bowditch" tool
    When I report a problem
    And I follow the link "Open the form on GitHub"
    Then GitHub is not opened
    And the dialog says "Write what happened first"

  Scenario: A cell that cannot be read is in the report as it was typed
    Given I open the "bowditch" tool with the example "link-traverse"
    When I select "rows.1.angle"
    And I type "89 75 xx"
    And I press "Enter"
    And I report a problem
    Then the report has "rows.1.angle: 89 75 xx"

  Scenario: A long report is copied for the user to paste
    Given I open the "grid-transformation" tool with the example "site-grid"
    When I open a transformation with 200 common points
    And I report a problem
    And I write that "The residuals are wrong" happened
    Then the dialog says "too long for a link"
    When I follow the link "Copy the report and open GitHub"
    Then the clipboard has the whole report
    And the dialog says "Paste it into the first box"
