Feature: The same results from the command line and from the site
  As a surveyor
  I want each way to use the calculation to give the same numbers
  So that I can use the one that suits the work

  Scenario Outline: The site shows the digits of the command line tool
    When I calculate the file "<file>" with "<program>"
    Then the site shows the same digits for that file in every result

    Examples:
      | program      | file                         |
      | traverse-cli | examples/link-traverse.json  |
      | traverse-cli | examples/loop-traverse.json  |
      | grid-cli     | examples/grid/site-grid.json |
