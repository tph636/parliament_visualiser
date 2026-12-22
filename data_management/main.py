import argparse
import importlib
import os

def main():
    parser = argparse.ArgumentParser(description="Data Management CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    # Subcommand for updating member of parliament
    parser_update_member = subparsers.add_parser('update_member_of_parliament', help='Update member of parliament data')
    parser_update_member.add_argument('--person-ids', nargs='*', type=int, default=None,
                                      help='Refresh only these member ids (default: active + new members)')
    parser_update_member.add_argument('--full', action='store_true',
                                      help='Also refresh details of all active members (monthly; default: only new members)')
    parser_update_member.set_defaults(func='db_ops.update_member_of_parliament.main')

    # Subcommand for updating governments
    parser_update_governments = subparsers.add_parser('update_governments', help='Update governments table')
    parser_update_governments.set_defaults(func='db_ops.update_governments.main')

    # Subcommand for updating government rosters
    parser_update_gov_members = subparsers.add_parser('update_government_members', help='Update government member rosters')
    parser_update_gov_members.set_defaults(func='db_ops.update_government_members.main')

    # Subcommand for updating the manual seating plans
    parser_update_seating_plan = subparsers.add_parser('update_seating_plan', help='Load manual seating plan files into the database')
    parser_update_seating_plan.set_defaults(func='db_ops.update_seating_plan.main')

    # Subcommand for updating speeches and välihuudot from the open data API
    parser_update_speeches = subparsers.add_parser('update_speeches', help='Fetch speeches and välihuudot from api.eduskunta.fi')
    parser_update_speeches.add_argument('--years', nargs='*', type=int, default=None,
                                        help='List only these years (default: current year, or all on a fresh database)')
    parser_update_speeches.set_defaults(func='db_ops.update_speeches.main')

    # Parse and execute
    args = parser.parse_args()

    # Dynamically import and call the function
    module_path, func_name = args.func.rsplit('.', 1)
    module = importlib.import_module(module_path)
    func = getattr(module, func_name)
    func(args)

if __name__ == "__main__":
    main()