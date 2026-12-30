Feature: Reporting a problem
  As a user of the tools
  I want my report to have what I entered and the version of the site
  So that Engtec can see the same problem without asking me

  Scenario: The report fills in the GitHub form
    Given a problem with the "Bowditch traverse" tool: "The ratio is wrong"
    And the data is the example "link-traverse"
    Then the title is "Bowditch traverse: The ratio is wrong"
    And the report fits in the address
    And the address is not too long
    And the address fills in only boxes of the GitHub form
    And the report has "- Version: v1.2.3 · abc1234"
    And the report has "- Browser: Test browser"
    And the report has "- Window: 1366 × 768"
    And the data in the report is the whole file

  Scenario: A report without data
    Given a problem with the "Front page" tool: "The page is empty"
    Then the report fits in the address
    And the report has "The page is empty"

  Scenario: A report that is too long for an address is pasted
    Given a problem with the "Grid transformation" tool: "The residuals are wrong"
    And the data is a transformation with 200 common points
    Then the report does not fit in the address
    And the address is not too long
    And the address fills in only boxes of the GitHub form
    And the data in the report is the whole file

  Scenario: A long description does not make a broken address
    Given a problem with the "Front page" tool: "x"
    And the description is 4000 characters long
    Then the report does not fit in the address
    And the address is not too long

  Scenario: Errors of the program are in the report
    Given a problem with the "Front page" tool: "The page is empty"
    And the program had the error "The module did not load"
    Then the report has "The module did not load"

  Scenario: Backticks in the data do not end the block early
    Given a problem with the "Front page" tool: "A strange name"
    And the data has a name with backticks
    Then the data in the report is the whole file
